"""Create the demo user and sample projects, assets, posts and a like.

Run from the backend folder after installing dependencies:

    python seed.py
"""

from sqlalchemy import select

import app.models  # noqa: F401  Register all tables before create_all.
import json
from app.core.security import hash_password
from app.database import Base, SessionLocal, engine
from app.models.like import Like
from app.models.post import Post
from app.models.project import Project
from app.models.subscription import Plan
from app.models.user import User
from app.services.generation import get_generation_service
from app.services.storage import get_storage_service

DEMO_USERNAME = "demo"
DEMO_EMAIL = "demo@example.com"
DEMO_PASSWORD = "demo1234"


def main() -> None:
    Base.metadata.create_all(bind=engine)
    get_storage_service().ensure_root()

    with SessionLocal() as db:
        # Seed subscription plans
        if db.scalar(select(Plan).limit(1)) is None:
            free_plan = Plan(
                name="free",
                display_name="Free",
                price_monthly=0,
                features=json.dumps([
                    "5 projects",
                    "Basic asset tools",
                    "Standard export quality",
                ]),
            )
            pro_plan = Plan(
                name="pro",
                display_name="Pro",
                price_monthly=999,  # $9.99
                features=json.dumps([
                    "Unlimited projects",
                    "HD export quality",
                    "Advanced asset tools",
                    "Priority support",
                ]),
            )
            db.add_all([free_plan, pro_plan])
            db.commit()
            print("Created subscription plans (free, pro).")
        else:
            print("Subscription plans already exist.")

        user = db.scalar(select(User).where(User.username == DEMO_USERNAME))
        if user is None:
            user = User(
                username=DEMO_USERNAME,
                email=DEMO_EMAIL,
                hashed_password=hash_password(DEMO_PASSWORD),
                display_name="Demo Artist",
                bio="I make images, music and video in one place.",
            )
            db.add(user)
            db.commit()
            db.refresh(user)
            print(f"Created demo user '{DEMO_USERNAME}'.")
        else:
            print(f"Demo user '{DEMO_USERNAME}' already exists.")

        existing_project = db.scalar(
            select(Project).where(Project.owner_id == user.id).limit(1)
        )
        if existing_project is not None:
            print("Sample projects already exist. Nothing else to do.")
            print(f"Login with username '{DEMO_USERNAME}' and password '{DEMO_PASSWORD}'.")
            return

        image_project = Project(
            owner_id=user.id,
            title="Neon Postcards",
            description="Colour studies for a night-city series.",
            type="image",
        )
        mix_project = Project(
            owner_id=user.id,
            title="Studio Session",
            description="Music and video experiments in one project.",
            type="mixed",
        )
        db.add_all([image_project, mix_project])
        db.commit()
        db.refresh(image_project)
        db.refresh(mix_project)

        service = get_generation_service()
        image = service.generate(
            db,
            user,
            image_project,
            "image",
            "A rainy neon street at midnight, reflections on wet asphalt",
            {"style": "cinematic"},
        )
        audio = service.generate(
            db,
            user,
            mix_project,
            "music",
            "A calm synth loop for a studio demo",
            {"duration": 4},
        )
        video = service.generate(
            db,
            user,
            mix_project,
            "video",
            "Slow camera move over a glowing city skyline",
            {},
        )

        first_post = Post(
            author_id=user.id,
            asset_id=image.id,
            caption="First light from the Neon Postcards series.",
            visibility="public",
        )
        second_post = Post(
            author_id=user.id,
            asset_id=audio.id,
            caption="Four seconds of a synth idea. More soon.",
            visibility="public",
        )
        db.add_all([first_post, second_post])
        db.commit()
        db.refresh(first_post)

        # One sample like makes the feed counters non-zero.
        db.add(Like(user_id=user.id, post_id=first_post.id))
        db.commit()

        print("Created sample projects, assets and posts.")
        print(f"Video placeholder asset id: {video.id}")
        print(f"Login with username '{DEMO_USERNAME}' and password '{DEMO_PASSWORD}'.")


if __name__ == "__main__":
    main()
