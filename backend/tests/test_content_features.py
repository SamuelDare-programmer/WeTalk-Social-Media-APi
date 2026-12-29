async def test_text_only_posts_invalid_object_id_and_pagination_bounds(client, create_user):
    user = await create_user(username="content_author")

    # Explicit empty media_ids
    post_empty = await client.post(
        "/api/v1/posts/",
        headers=user["headers"],
        json={"caption": "Hello text world", "media_ids": []},
    )
    assert post_empty.status_code == 201, post_empty.text
    assert post_empty.json()["media"] == []

    # Omitted media_ids
    post_omitted = await client.post(
        "/api/v1/posts/",
        headers=user["headers"],
        json={"caption": "No media field at all"},
    )
    assert post_omitted.status_code == 201, post_omitted.text
    assert post_omitted.json()["media"] == []

    # Malformed ObjectId returns 400 JSON
    bad_post = await client.get("/api/v1/posts/not-a-valid-oid", headers=user["headers"])
    assert bad_post.status_code == 400
    assert bad_post.json()["error_code"] == "invalid_input"

    bad_user = await client.get("/api/v1/posts/user/not-a-valid-oid", headers=user["headers"])
    assert bad_user.status_code == 400
    assert bad_user.json()["error_code"] == "invalid_input"

    # Pagination bounds validation
    limit_zero = await client.get("/api/v1/posts/?limit=0", headers=user["headers"])
    assert limit_zero.status_code == 422

    limit_huge = await client.get("/api/v1/posts/?limit=500", headers=user["headers"])
    assert limit_huge.status_code == 422


async def test_engagement_like_comment_bookmark_share(client, create_user):
    author = await create_user(username="eng_author")
    actor = await create_user(username="eng_actor")

    post_resp = await client.post(
        "/api/v1/posts/",
        headers=author["headers"],
        json={"caption": "Golden hour", "media_ids": []},
    )
    assert post_resp.status_code == 201
    post_id = post_resp.json()["_id"]

    # Like / idempotent like / unlike
    assert (
        await client.post(f"/api/v1/posts/{post_id}/likes", headers=actor["headers"])
    ).status_code == 200
    assert (
        await client.post(f"/api/v1/posts/{post_id}/likes", headers=actor["headers"])
    ).status_code == 200
    after_like = await client.get(f"/api/v1/posts/{post_id}", headers=actor["headers"])
    assert after_like.json()["likes_count"] == 1

    assert (
        await client.delete(f"/api/v1/posts/{post_id}/likes", headers=actor["headers"])
    ).status_code == 200
    after_unlike = await client.get(f"/api/v1/posts/{post_id}", headers=actor["headers"])
    assert after_unlike.json()["likes_count"] == 0

    # Comment creates notification with real metadata["content"]
    comment_text = "Incredible lighting!"
    comment_resp = await client.post(
        f"/api/v1/posts/{post_id}/comments",
        headers=actor["headers"],
        json={"content": comment_text},
    )
    assert comment_resp.status_code == 201, comment_resp.text

    notifs_resp = await client.get("/api/v1/notifications", headers=author["headers"])
    assert notifs_resp.status_code == 200
    comment_notifs = [n for n in notifs_resp.json()["items"] if n["type"] == "comment"]
    assert len(comment_notifs) == 1
    assert comment_notifs[0]["metadata"]["content"] == comment_text

    # Bookmark / unbookmark
    assert (
        await client.post(f"/api/v1/posts/{post_id}/bookmark", headers=actor["headers"])
    ).status_code == 200
    bookmarks = await client.get("/api/v1/posts/bookmarks", headers=actor["headers"])
    assert bookmarks.status_code == 200
    assert [p["_id"] for p in bookmarks.json()] == [post_id]
    assert bookmarks.json()[0]["is_bookmarked"] is True

    assert (
        await client.delete(f"/api/v1/posts/{post_id}/bookmark", headers=actor["headers"])
    ).status_code == 200
    bookmarks_after = await client.get("/api/v1/posts/bookmarks", headers=actor["headers"])
    assert bookmarks_after.status_code == 200
    assert bookmarks_after.json() == []

    # Share / repost returns 201 and increments share_count on original post
    share_resp = await client.post(
        f"/api/v1/posts/{post_id}/share",
        headers=actor["headers"],
        json={"caption": "Boosted!"},
    )
    assert share_resp.status_code == 201, share_resp.text
    assert share_resp.json()["original_post"]["_id"] == post_id

    original_after_share = await client.get(f"/api/v1/posts/{post_id}", headers=author["headers"])
    assert original_after_share.status_code == 200
    assert original_after_share.json()["share_count"] == 1


async def test_discovery_search_and_explore_filters(client, create_user, upload_test_image):
    creator = await create_user(username="sunset_creator", first_name="Sunny", last_name="Day")
    viewer = await create_user(username="explore_viewer")

    uploaded = await upload_test_image(creator["headers"], filename="sunset.png")
    image_post = await client.post(
        "/api/v1/posts/",
        headers=creator["headers"],
        json={"caption": "Ocean #sunset vibes", "media_ids": [uploaded["media_id"]]},
    )
    assert image_post.status_code == 201
    image_post_id = image_post.json()["_id"]

    # Text-only post should be excluded when filtering explore by type=image
    text_post = await client.post(
        "/api/v1/posts/",
        headers=creator["headers"],
        json={"caption": "Plain text update", "media_ids": []},
    )
    assert text_post.status_code == 201
    text_post_id = text_post.json()["_id"]

    explore_images = await client.get(
        "/api/v1/discovery/explore",
        params={"type": "image"},
        headers=viewer["headers"],
    )
    assert explore_images.status_code == 200
    explore_ids = [p["_id"] for p in explore_images.json()]
    assert image_post_id in explore_ids
    assert text_post_id not in explore_ids

    tag_search = await client.get(
        "/api/v1/discovery/search",
        params={"q": "sunset", "type": "tag"},
        headers=viewer["headers"],
    )
    assert tag_search.status_code == 200
    assert any(item["name"] == "sunset" for item in tag_search.json())

    user_search = await client.get(
        "/api/v1/discovery/search",
        params={"q": "sunset_creator", "type": "user"},
        headers=viewer["headers"],
    )
    assert user_search.status_code == 200
    assert any(item["username"] == "sunset_creator" for item in user_search.json())

    # /discovery/search rejects invalid type=image (only user|tag|place allowed)
    invalid_search = await client.get(
        "/api/v1/discovery/search",
        params={"q": "sunset", "type": "image"},
        headers=viewer["headers"],
    )
    assert invalid_search.status_code == 422


async def test_stories_lifecycle(client, create_user, upload_test_image, mock_external_services):
    owner = await create_user(username="story_owner")
    viewer = await create_user(username="story_viewer")

    follow_resp = await client.post(
        f"/api/v1/users/{owner['id']}/follow",
        headers=viewer["headers"],
    )
    assert follow_resp.status_code == 200

    uploaded = await upload_test_image(owner["headers"], filename="story.png")
    create_resp = await client.post(
        "/api/v1/stories/",
        headers=owner["headers"],
        json={"media_id": uploaded["media_id"], "caption": "Morning walk"},
    )
    assert create_resp.status_code == 201, create_resp.text
    story_id = create_resp.json()["id"]

    # Feed shows story as unviewed
    feed_resp = await client.get("/api/v1/stories/feed", headers=viewer["headers"])
    assert feed_resp.status_code == 200
    feed_items = feed_resp.json()
    assert len(feed_items) == 1
    assert feed_items[0]["stories"][0]["id"] == story_id
    assert feed_items[0]["stories"][0]["viewed"] is False

    # View is idempotent
    assert (
        await client.post(f"/api/v1/stories/{story_id}/view", headers=viewer["headers"])
    ).status_code == 200
    assert (
        await client.post(f"/api/v1/stories/{story_id}/view", headers=viewer["headers"])
    ).status_code == 200

    # React returns 200
    react_resp = await client.post(
        f"/api/v1/stories/{story_id}/react",
        headers=viewer["headers"],
        json={"emoji": "🔥"},
    )
    assert react_resp.status_code == 200

    # Viewers and reactions restricted to owner
    owner_viewers = await client.get(
        f"/api/v1/stories/{story_id}/viewers",
        headers=owner["headers"],
    )
    assert owner_viewers.status_code == 200
    assert len(owner_viewers.json()) == 1
    assert owner_viewers.json()[0]["user_id"] == viewer["id"]

    non_owner_viewers = await client.get(
        f"/api/v1/stories/{story_id}/viewers",
        headers=viewer["headers"],
    )
    assert non_owner_viewers.status_code == 403

    owner_reactions = await client.get(
        f"/api/v1/stories/{story_id}/reactions",
        headers=owner["headers"],
    )
    assert owner_reactions.status_code == 200
    assert owner_reactions.json()[0]["emoji"] == "🔥"

    non_owner_reactions = await client.get(
        f"/api/v1/stories/{story_id}/reactions",
        headers=viewer["headers"],
    )
    assert non_owner_reactions.status_code == 403

    # Non-owner cannot delete; owner deletes with 204 and cleans up Cloudinary asset
    assert (
        await client.delete(f"/api/v1/stories/{story_id}", headers=viewer["headers"])
    ).status_code == 403

    del_resp = await client.delete(f"/api/v1/stories/{story_id}", headers=owner["headers"])
    assert del_resp.status_code == 204
    assert del_resp.content == b""

    destroyed_ids = {item["public_id"] for item in mock_external_services["destroyed_assets"]}
    assert uploaded["public_id"] in destroyed_ids
