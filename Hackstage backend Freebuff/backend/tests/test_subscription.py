"""Subscription plans, checkout, cancellation and project limit gate."""

from fastapi.testclient import TestClient

API = "/api/v1"


def test_plans_list(client: TestClient) -> None:
    """Plans are seeded and can be listed."""
    r = client.get(f"{API}/plans")
    assert r.status_code == 200, r.text
    plans = r.json()
    assert len(plans) == 2
    plan_names = {p["name"] for p in plans}
    assert "free" in plan_names
    assert "pro" in plan_names
    # Verify features are parsed
    pro_plan = next(p for p in plans if p["name"] == "pro")
    assert len(pro_plan["features"]) > 0
    assert "Unlimited projects" in pro_plan["features"]


def test_subscription_flow(client: TestClient, make_user) -> None:
    """User can check out (demo) and cancel a subscription."""
    user = make_user("alice")
    h = user["headers"]

    # Initially no subscription
    r = client.get(f"{API}/subscription", headers=h)
    assert r.status_code == 200, r.text
    assert r.json() is None

    # Get plans to find pro plan id
    plans = client.get(f"{API}/plans").json()
    pro_plan = next(p for p in plans if p["name"] == "pro")

    # Demo checkout to pro
    r = client.post(f"{API}/subscription/checkout", json={"plan_id": pro_plan["id"]}, headers=h)
    assert r.status_code == 201, r.text
    sub = r.json()
    assert sub["status"] == "active"
    assert sub["plan"]["name"] == "pro"

    # Get subscription now returns it
    r = client.get(f"{API}/subscription", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["id"] == sub["id"]

    # Cancel subscription
    r = client.post(f"{API}/subscription/cancel", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "cancelled"
    assert r.json()["cancelled_at"] is not None

    # Get subscription now returns None (only active subscriptions)
    r = client.get(f"{API}/subscription", headers=h)
    assert r.status_code == 200, r.text
    assert r.json() is None


def test_project_limit_gate_free_user(client: TestClient, make_user) -> None:
    """Free users can only create 5 projects."""
    user = make_user("alice")
    h = user["headers"]

    # Create 5 projects successfully
    for i in range(5):
        r = client.post(f"{API}/projects", json={"title": f"Project {i}", "type": "mixed"}, headers=h)
        assert r.status_code == 201, r.text

    # 6th project should fail with 402
    r = client.post(f"{API}/projects", json={"title": "Project 6", "type": "mixed"}, headers=h)
    assert r.status_code == 402, r.text
    assert "project_limit_reached" in r.json()["code"]


def test_project_limit_gate_pro_user(client: TestClient, make_user) -> None:
    """Pro users can create unlimited projects."""
    user = make_user("alice")
    h = user["headers"]

    # Upgrade to pro
    plans = client.get(f"{API}/plans").json()
    pro_plan = next(p for p in plans if p["name"] == "pro")
    client.post(f"{API}/subscription/checkout", json={"plan_id": pro_plan["id"]}, headers=h)

    # Create more than 5 projects
    for i in range(10):
        r = client.post(f"{API}/projects", json={"title": f"Project {i}", "type": "mixed"}, headers=h)
        assert r.status_code == 201, r.text


def test_checkout_invalid_plan(client: TestClient, make_user) -> None:
    """Checkout with invalid plan id returns 404."""
    user = make_user("alice")
    h = user["headers"]

    r = client.post(f"{API}/subscription/checkout", json={"plan_id": 99999}, headers=h)
    assert r.status_code == 404, r.text


def test_cancel_without_subscription(client: TestClient, make_user) -> None:
    """Cancelling without an active subscription returns 404."""
    user = make_user("alice")
    h = user["headers"]

    r = client.post(f"{API}/subscription/cancel", headers=h)
    assert r.status_code == 404, r.text
    assert "no_subscription" in r.json()["code"]
