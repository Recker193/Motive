"""Create the free and pro plans if there are none. Safe to run again; makes no users or sample data.

Hosted: fly ssh console -a hackstage-api -C "python seed_plans.py"
"""

import json

from sqlalchemy import select

from app.database import Base, SessionLocal, engine
from app.models.subscription import Plan


def ensure_plans() -> bool:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        if db.scalar(select(Plan).limit(1)) is not None:
            return False
        db.add_all([
            Plan(name="free", display_name="Free", price_monthly=0,
                 features=json.dumps(["5 projects", "Basic asset tools", "Standard export quality"])),
            Plan(name="pro", display_name="Pro", price_monthly=999,  # $9.99
                 features=json.dumps(["Unlimited projects", "HD export quality", "Advanced asset tools", "Priority support"])),
        ])
        db.commit()
        return True


if __name__ == "__main__":
    print("Created subscription plans (free, pro)." if ensure_plans() else "Subscription plans already exist.")
