// Package api conține rutele HTTP. Aici doar citim cererea, apelăm modulul
// potrivit și scriem răspunsul JSON.
package api

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"hackstage/internal/jobs"
	"hackstage/internal/projects"
)

type API struct {
	projects *projects.Store
	jobs     *jobs.Pool
}

// New leagă fiecare rută de funcția care îi răspunde.
func New(store *projects.Store, pool *jobs.Pool) http.Handler {
	a := &API{projects: store, jobs: pool}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", a.health)
	mux.HandleFunc("POST /api/v1/projects", a.createProject)
	mux.HandleFunc("GET /api/v1/projects", a.listProjects)
	mux.HandleFunc("POST /api/v1/projects/{id}/jobs", a.createJob)
	mux.HandleFunc("GET /api/v1/jobs/{id}", a.getJob)
	return logRequests(mux)
}

func (a *API) health(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (a *API) createProject(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if !readJSON(w, r, &body) {
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" {
		writeError(w, http.StatusBadRequest, "câmpul name e obligatoriu")
		return
	}
	writeJSON(w, http.StatusCreated, a.projects.Create(name))
}

func (a *API) listProjects(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, a.projects.List())
}

func (a *API) createJob(w http.ResponseWriter, r *http.Request) {
	// Citim mereu corpul înainte de răspuns, altfel conexiunea se poate rupe.
	var body struct {
		Kind string `json:"kind"`
	}
	if !readJSON(w, r, &body) {
		return
	}

	// Un ID care nu e număr devine 0, adică "nu există".
	id, _ := strconv.Atoi(r.PathValue("id"))
	if _, ok := a.projects.Get(id); !ok {
		writeError(w, http.StatusNotFound, "proiectul nu există")
		return
	}
	switch body.Kind {
	case "image", "music", "video": // în Go, case nu are nevoie de break
	default:
		writeError(w, http.StatusBadRequest, "kind trebuie să fie image, music sau video")
		return
	}

	job, err := a.jobs.Submit(id, body.Kind)
	if err != nil {
		writeError(w, http.StatusServiceUnavailable, err.Error())
		return
	}
	// 202 Accepted = am primit jobul, se lucrează la el în fundal.
	writeJSON(w, http.StatusAccepted, job)
}

func (a *API) getJob(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.Atoi(r.PathValue("id"))
	job, ok := a.jobs.Get(id)
	if !ok {
		writeError(w, http.StatusNotFound, "jobul nu există")
		return
	}
	writeJSON(w, http.StatusOK, job)
}

// --- funcții ajutătoare ---

// readJSON citește corpul cererii (maxim 1 MB) în dst.
func readJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	if err := json.NewDecoder(r.Body).Decode(dst); err != nil {
		writeError(w, http.StatusBadRequest, "JSON invalid")
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(data); err != nil {
		slog.Error("nu pot scrie răspunsul", "error", err)
	}
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

// logRequests scrie o linie de log după fiecare cerere.
func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		slog.Info("cerere", "method", r.Method, "path", r.URL.Path,
			"duration_ms", time.Since(start).Milliseconds())
	})
}
