# Hackstage: pachet de lansare pentru artiști

Artistul descrie o piesă, iar AI-ul generează texte de promovare, un calendar de postări și un prompt pentru copertă. Un notebook PyTorch arată cum recomandăm ce conținut să posteze.

## Structură

- `frontend/` Next.js (TypeScript + Tailwind), pagina principală în `src/app/page.tsx`
- `backend/` FastAPI, API-ul în `app/main.py`
- `notebooks/` Jupyter, `recomandator_pytorch.ipynb` (model de recomandare cu embeddings)
- `.env.example` cheile necesare

## Pornire

Backend (terminal 1):

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy ..\.env.example .env   # pune cheia ANTHROPIC_API_KEY (opțional)
uvicorn app.main:app --reload
```

Frontend (terminal 2):

```powershell
cd frontend
pnpm dev
```

Deschide http://localhost:3000. Fără cheie Claude, backend-ul răspunde cu texte demo.

Notebook:

```powershell
py -3.12 -m jupyter lab notebooks
```

Sau deschide fișierul `.ipynb` direct în VS Code și alege kernelul Python 3.12.

## Note

- Folosește `py -3.12`, nu `python` (pe laptop `python` e altă versiune, fără pip).
- PyTorch rulează pe procesor până actualizezi driverul NVIDIA (GTX 1650). După update, `torch.cuda.is_available()` devine `True`.
