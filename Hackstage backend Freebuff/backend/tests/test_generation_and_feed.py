"""A small end-to-end check for mock generation, posting, feed and likes."""

from fastapi.testclient import TestClient


def test_generation_post_feed_and_like(client: TestClient, make_user) -> None:
    alice = make_user("alice")
    bob = make_user("bob")

    project = client.post(
        "/api/v1/projects",
        json={"title": "Generated", "type": "image"},
        headers=alice["headers"],
    ).json()

    generated = client.post(
        "/api/v1/generate/image",
        json={
            "project_id": project["id"],
            "prompt": "A rainy neon street",
            "options": {},
        },
        headers=alice["headers"],
    )
    assert generated.status_code == 201, generated.text
    asset = generated.json()
    assert asset["source"] == "generated"
    assert asset["prompt"] == "A rainy neon street"

    # "music" is the endpoint name, but an Asset uses the kind "audio".
    music = client.post(
        "/api/v1/generate/music",
        json={
            "project_id": project["id"],
            "prompt": "A short synth loop",
            "options": {"duration": 1},
        },
        headers=alice["headers"],
    )
    assert music.status_code == 201, music.text
    assert music.json()["kind"] == "audio"
    assert music.json()["mime_type"] == "audio/wav"

    published = client.post(
        "/api/v1/posts",
        json={"asset_id": asset["id"], "caption": "First post", "visibility": "public"},
        headers=alice["headers"],
    )
    assert published.status_code == 201, published.text
    post = published.json()

    # A public asset can be read by a visitor without a token.
    public_file = client.get(f"/api/v1/assets/{asset['id']}/file")
    assert public_file.status_code == 200

    # Publish the generated audio too, so the feed serializes both kinds.
    music_post = client.post(
        "/api/v1/posts",
        json={
            "asset_id": music.json()["id"],
            "caption": "A music post",
            "visibility": "public",
        },
        headers=alice["headers"],
    )
    assert music_post.status_code == 201, music_post.text

    feed = client.get("/api/v1/feed", headers=bob["headers"])
    assert feed.status_code == 200
    assert feed.json()["total"] == 2
    image_item = next(item for item in feed.json()["items"] if item["id"] == post["id"])
    assert image_item["likes_count"] == 0

    liked = client.post(
        f"/api/v1/posts/{post['id']}/like",
        headers=bob["headers"],
    )
    assert liked.status_code == 200
    assert liked.json() == {"post_id": post["id"], "liked": True, "likes_count": 1}

    # Liking twice is idempotent and keeps the unique pair in the database.
    again = client.post(
        f"/api/v1/posts/{post['id']}/like",
        headers=bob["headers"],
    )
    assert again.status_code == 200
    assert again.json()["likes_count"] == 1

    unliked = client.delete(
        f"/api/v1/posts/{post['id']}/like",
        headers=bob["headers"],
    )
    assert unliked.status_code == 200
    assert unliked.json() == {"post_id": post["id"], "liked": False, "likes_count": 0}
