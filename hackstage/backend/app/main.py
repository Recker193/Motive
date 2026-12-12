"""Backend FastAPI pentru Hackstage: pachet de lansare pentru artiști."""
import os
from datetime import date, timedelta

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

load_dotenv()

app = FastAPI(title="Hackstage API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class Track(BaseModel):
    title: str
    genre: str
    mood: str = ""
    description: str = ""


PLATFORM_TIPS = {
    "pop": ["TikTok", "Instagram Reels", "Spotify"],
    "rap": ["TikTok", "YouTube Shorts", "Instagram Reels"],
    "rock": ["YouTube", "Instagram", "Spotify"],
    "electronic": ["SoundCloud", "TikTok", "YouTube"],
}


def posting_calendar(genre: str) -> list[dict]:
    platforms = PLATFORM_TIPS.get(genre.lower(), ["Instagram", "TikTok", "YouTube"])
    start = date.today()
    plan = [
        ("Teaser 15s", 0),
        ("Coperta + anunț dată lansare", 2),
        ("Lansare piesă", 5),
        ("Behind the scenes", 7),
        ("Răspuns la comentariile fanilor", 10),
    ]
    return [
        {"date": (start + timedelta(days=d)).isoformat(), "platform": platforms[i % len(platforms)], "content": c}
        for i, (c, d) in enumerate(plan)
    ]


def promo_texts(track: Track) -> list[str]:
    """Folosește Claude dacă există ANTHROPIC_API_KEY, altfel texte demo."""
    key = os.getenv("ANTHROPIC_API_KEY")
    if key:
        from anthropic import Anthropic

        client = Anthropic(api_key=key)
        msg = client.messages.create(
            model=os.getenv("CLAUDE_MODEL", "claude-sonnet-5-5"),
            max_tokens=400,
            messages=[{
                "role": "user",
                "content": f"Scrie 3 texte scurte de promovare (câte o linie, fără numerotare) pentru piesa "
                           f"'{track.title}', gen {track.genre}, atmosferă {track.mood}. {track.description}",
            }],
        )
        return [line.strip() for line in msg.content[0].text.splitlines() if line.strip()][:3]
    return [
        f"🔥 '{track.title}' vine curând. Ești pregătit?",
        f"Noua mea piesă {track.genre} e aproape. Salvează-o pe Spotify!",
        f"'{track.title}': {track.mood or 'energie pură'}. Link în bio.",
    ]


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/launch-pack")
def launch_pack(track: Track):
    return {
        "track": track,
        "promo_texts": promo_texts(track),
        "calendar": posting_calendar(track.genre),
        "cover_prompt": f"Album cover, {track.genre}, {track.mood}, inspired by '{track.title}', bold typography",
    }
