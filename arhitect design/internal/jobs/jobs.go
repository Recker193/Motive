// Package jobs rulează munca lungă în fundal, cu un număr fix de workeri.
// Astfel cererea HTTP răspunde imediat, iar laptopul nu e supraîncărcat.
package jobs

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"
)

// Stările prin care trece un job: queued -> running -> done sau failed.
const (
	Queued  = "queued"
	Running = "running"
	Done    = "done"
	Failed  = "failed"
)

var (
	ErrQueueFull = errors.New("coada de joburi e plină")
	ErrClosed    = errors.New("serverul se oprește")
)

type Job struct {
	ID        int    `json:"id"`
	ProjectID int    `json:"project_id"`
	Kind      string `json:"kind"` // image, music sau video
	Status    string `json:"status"`
	Error     string `json:"error,omitempty"`
}

// WorkFunc e funcția care face munca (ca std::function în C++).
// Trebuie să se oprească atunci când ctx este anulat.
type WorkFunc func(ctx context.Context, job Job) error

type Pool struct {
	work    WorkFunc
	timeout time.Duration

	queue  chan int // coadă thread-safe cu ID-uri de joburi
	ctx    context.Context
	cancel context.CancelFunc // anulează toate joburile
	wg     sync.WaitGroup     // numără workerii activi, ca să-i putem aștepta

	mu     sync.Mutex // protejează câmpurile de mai jos
	jobs   []Job
	closed bool
}

func NewPool(workers, queueSize int, timeout time.Duration, work WorkFunc) *Pool {
	ctx, cancel := context.WithCancel(context.Background())
	p := &Pool{
		work:    work,
		timeout: timeout,
		queue:   make(chan int, queueSize),
		ctx:     ctx,
		cancel:  cancel,
	}
	for range workers {
		p.wg.Go(p.worker) // pornește un worker într-o goroutine
	}
	return p
}

// Submit pune un job la coadă. Nu blochează: dacă e plină, întoarce eroare.
func (p *Pool) Submit(projectID int, kind string) (Job, error) {
	p.mu.Lock()
	defer p.mu.Unlock()

	if p.closed {
		return Job{}, ErrClosed
	}
	job := Job{ID: len(p.jobs) + 1, ProjectID: projectID, Kind: kind, Status: Queued}
	select {
	case p.queue <- job.ID:
		p.jobs = append(p.jobs, job)
		return job, nil
	default:
		return Job{}, ErrQueueFull
	}
}

// Get întoarce starea curentă a unui job.
func (p *Pool) Get(id int) (Job, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if id < 1 || id > len(p.jobs) {
		return Job{}, false
	}
	return p.jobs[id-1], true
}

// Shutdown nu mai primește joburi și le așteaptă pe cele existente.
// Dacă expiră ctx, le anulează pe cele rămase.
func (p *Pool) Shutdown(ctx context.Context) error {
	p.mu.Lock()
	if !p.closed {
		p.closed = true
		close(p.queue) // workerii golesc coada, apoi ies din buclă
	}
	p.mu.Unlock()
	defer p.cancel()

	finished := make(chan struct{})
	go func() {
		p.wg.Wait()
		close(finished)
	}()

	select {
	case <-finished:
		return nil
	case <-ctx.Done():
		p.cancel()
		<-finished
		return ctx.Err()
	}
}

// worker ia joburi din coadă, unul câte unul, până când coada e închisă.
func (p *Pool) worker() {
	for id := range p.queue {
		p.run(id)
	}
}

func (p *Pool) run(id int) {
	job := p.setStatus(id, Running, "")
	slog.Info("job pornit", "job_id", id, "kind", job.Kind)

	// Fiecare job are propriul timeout și se anulează odată cu p.ctx.
	ctx, cancel := context.WithTimeout(p.ctx, p.timeout)
	defer cancel()

	start := time.Now()
	if err := p.work(ctx, job); err != nil {
		p.setStatus(id, Failed, err.Error())
		slog.Error("job eșuat", "job_id", id, "error", err)
		return
	}
	p.setStatus(id, Done, "")
	slog.Info("job terminat", "job_id", id, "duration_ms", time.Since(start).Milliseconds())
}

func (p *Pool) setStatus(id int, status, errText string) Job {
	p.mu.Lock()
	defer p.mu.Unlock()
	job := &p.jobs[id-1] // pointer, ca să modificăm elementul din listă
	job.Status = status
	job.Error = errText
	return *job
}
