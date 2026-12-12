// Hackstage - backend Go, "monolit modular":
// un singur program (.exe), împărțit în module separate:
//
//	internal/projects  proiectele utilizatorului
//	internal/jobs      coada de joburi și workerii
//	internal/api       rutele HTTP care leagă modulele
//
// main.go doar pornește modulele, le leagă între ele și le oprește curat.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"hackstage/internal/api"
	"hackstage/internal/jobs"
	"hackstage/internal/projects"
)

const (
	addr            = "127.0.0.1:8080" // doar de pe acest laptop; Python folosește 8000
	workerCount     = 3                // câte joburi rulează simultan, maxim
	queueSize       = 20               // câte joburi pot aștepta la coadă, maxim
	jobTimeout      = 30 * time.Second // cât poate dura un job
	shutdownTimeout = 10 * time.Second // cât așteptăm la oprire
)

func main() {
	// Loguri structurate: fiecare linie e un JSON cu câmpuri (level, msg, ...).
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	// În Go nu există excepții: funcțiile întorc o eroare, iar noi o verificăm.
	if err := run(); err != nil {
		slog.Error("serverul s-a oprit cu eroare", "error", err)
		os.Exit(1)
	}
}

func run() error {
	// ctx este un "semnal de oprire". Se anulează când apeși Ctrl+C.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	// defer = se execută la ieșirea din funcție (ca un destructor, RAII în C++).
	defer stop()

	// Pornim modulele.
	store := projects.NewStore()
	pool := jobs.NewPool(workerCount, queueSize, jobTimeout, simulateWork)

	server := &http.Server{
		Addr:              addr,
		Handler:           api.New(store, pool),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	// "go" pornește o goroutine: un thread foarte ușor, administrat de Go.
	// Canalul (chan) e o coadă thread-safe prin care primim eroarea înapoi.
	serverErr := make(chan error, 1)
	go func() {
		slog.Info("server pornit", "url", "http://"+addr)
		serverErr <- server.ListenAndServe()
	}()

	// select așteaptă primul eveniment: ori serverul cade, ori apeși Ctrl+C.
	var runErr error
	select {
	case runErr = <-serverErr: // de exemplu, portul e deja ocupat
	case <-ctx.Done():
		slog.Info("oprire cerută, termin ce e în lucru")
	}
	stop() // de aici încolo, un al doilea Ctrl+C oprește programul imediat

	// Oprire curată: întâi nu mai primim cereri, apoi terminăm joburile.
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	httpErr := server.Shutdown(shutdownCtx)
	jobsErr := pool.Shutdown(shutdownCtx)

	if err := errors.Join(runErr, httpErr, jobsErr); err != nil {
		return err
	}
	slog.Info("server oprit curat")
	return nil
}

// simulateWork ține locul generării reale: doar așteaptă 2 secunde.
// TODO: aici se va apela serviciul care generează imagini, muzică sau video.
func simulateWork(ctx context.Context, job jobs.Job) error {
	select {
	case <-time.After(2 * time.Second):
		return nil
	case <-ctx.Done(): // timeout sau oprirea serverului
		return ctx.Err()
	}
}
