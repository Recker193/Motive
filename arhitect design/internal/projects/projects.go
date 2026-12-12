// Package projects ține proiectele utilizatorului.
// Momentan sunt doar în memorie: se pierd când oprești serverul.
package projects

import (
	"sync"
	"time"
)

// Textele `json:"..."` spun cum se numește câmpul în JSON.
type Project struct {
	ID        int       `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

// Store e ca o clasă C++ cu membri privați (literă mică = privat pachetului).
// Cererile HTTP rulează în paralel, deci lista e protejată de un mutex.
type Store struct {
	mu   sync.Mutex
	list []Project
}

// NewStore ține locul constructorului.
func NewStore() *Store {
	return &Store{list: []Project{}}
}

// (s *Store) înseamnă că funcția e o metodă a lui Store; s este "this".
func (s *Store) Create(name string) Project {
	s.mu.Lock()
	defer s.mu.Unlock() // ca std::lock_guard

	p := Project{ID: len(s.list) + 1, Name: name, CreatedAt: time.Now()}
	s.list = append(s.list, p) // ca push_back
	return p
}

// List întoarce o copie, ca nimeni din afară să nu modifice lista internă.
func (s *Store) List() []Project {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Project{}, s.list...)
}

// Get întoarce proiectul și true, sau false dacă nu există.
func (s *Store) Get(id int) (Project, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if id < 1 || id > len(s.list) {
		return Project{}, false
	}
	return s.list[id-1], true
}
