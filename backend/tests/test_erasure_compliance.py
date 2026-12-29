async def test_data_export_and_account_erasure_cascade(
    client, create_user, upload_test_image, mock_external_services
):
    from app.core.db.models import User, UserBlocks, UserFollows
    from app.discovery.models import Hashtag
    from app.engagement.models import Bookmark, Comment, PostLike
    from app.messenger.models import Conversation, Message
    from app.notification.models import Notification
    from app.posts.models import Media, Post
    from app.stories.models import Story, StoryView
    from app.stories.reactions_models import StoryReaction
    from beanie import PydanticObjectId

    alice = await create_user(username="erase_alice", password="ErasePassword123!")
    bob = await create_user(username="erase_bob")
    charlie = await create_user(username="erase_charlie")

    # Mutual follows + block
    assert (
        await client.post(f"/api/v1/users/{bob['id']}/follow", headers=alice["headers"])
    ).status_code == 200
    assert (
        await client.post(f"/api/v1/users/{alice['id']}/follow", headers=bob["headers"])
    ).status_code == 200
    assert (
        await client.post(f"/api/v1/users/{charlie['id']}/block", headers=alice["headers"])
    ).status_code == 200

    # Alice uploads media and creates a post with a hashtag
    post_media = await upload_test_image(alice["headers"], filename="erase_post.png")
    alice_post_resp = await client.post(
        "/api/v1/posts/",
        headers=alice["headers"],
        json={"caption": "Goodbye post #erasuretest", "media_ids": [post_media["media_id"]]},
    )
    assert alice_post_resp.status_code == 201
    alice_post_id = alice_post_resp.json()["_id"]

    # Bob creates a post; Alice likes, comments, and bookmarks it; Bob likes & comments on Alice's post
    bob_post_resp = await client.post(
        "/api/v1/posts/",
        headers=bob["headers"],
        json={"caption": "Bob keeps this", "media_ids": []},
    )
    assert bob_post_resp.status_code == 201
    bob_post_id = bob_post_resp.json()["_id"]

    assert (
        await client.post(f"/api/v1/posts/{bob_post_id}/likes", headers=alice["headers"])
    ).status_code == 200
    assert (
        await client.post(
            f"/api/v1/posts/{bob_post_id}/comments",
            headers=alice["headers"],
            json={"content": "Alice comment"},
        )
    ).status_code == 201
    assert (
        await client.post(f"/api/v1/posts/{bob_post_id}/bookmark", headers=alice["headers"])
    ).status_code == 200

    assert (
        await client.post(f"/api/v1/posts/{alice_post_id}/likes", headers=bob["headers"])
    ).status_code == 200
    assert (
        await client.post(
            f"/api/v1/posts/{alice_post_id}/comments",
            headers=bob["headers"],
            json={"content": "Bob comment"},
        )
    ).status_code == 201

    # Alice uploads media and creates a story; Bob views & reacts
    story_media = await upload_test_image(alice["headers"], filename="erase_story.png")
    story_resp = await client.post(
        "/api/v1/stories/",
        headers=alice["headers"],
        json={"media_id": story_media["media_id"], "caption": "Ephemeral story"},
    )
    assert story_resp.status_code == 201
    story_id = story_resp.json()["id"]
    assert (
        await client.post(f"/api/v1/stories/{story_id}/view", headers=bob["headers"])
    ).status_code == 200
    assert (
        await client.post(
            f"/api/v1/stories/{story_id}/react",
            headers=bob["headers"],
            json={"emoji": "👋"},
        )
    ).status_code == 200

    # Conversation with messages from both Alice and Bob
    conv_resp = await client.post(
        "/api/v1/conversations/",
        headers=alice["headers"],
        json={"participant_ids": [bob["id"]]},
    )
    assert conv_resp.status_code == 201
    conv_id = conv_resp.json()["_id"]
    assert (
        await client.post(
            f"/api/v1/conversations/{conv_id}/messages",
            headers=alice["headers"],
            json={"content": "Bye from Alice"},
        )
    ).status_code == 201
    assert (
        await client.post(
            f"/api/v1/conversations/{conv_id}/messages",
            headers=bob["headers"],
            json={"content": "Take care Bob"},
        )
    ).status_code == 201

    # Verify Bob's counters before deletion
    bob_before = await User.get(PydanticObjectId(bob["id"]))
    assert bob_before is not None
    assert bob_before.followers_count == 1
    assert bob_before.following_count == 1

    # 1. Data export returns 200 JSON attachment with Cache-Control: no-store
    export_resp = await client.get("/api/v1/auth/users/me/export", headers=alice["headers"])
    assert export_resp.status_code == 200, export_resp.text
    assert "no-store" in export_resp.headers.get("cache-control", "")
    assert "attachment" in export_resp.headers.get("content-disposition", "")
    archive = export_resp.json()
    assert archive["profile"]["username"] == alice["username"]
    assert "password_hash" not in archive["profile"]
    assert "token_version" not in archive["profile"]
    assert len(archive["posts"]) == 1
    assert len(archive["media"]) == 2
    assert all("public_id" not in m for m in archive["media"])
    assert len(archive["stories"]) == 1
    assert len(archive["messages_sent"]) == 1

    # 2. Wrong password rejected without deleting account
    bad_delete = await client.request(
        "DELETE",
        "/api/v1/auth/users/me",
        headers=alice["headers"],
        json={"password": "WrongPassword999!"},
    )
    assert bad_delete.status_code == 401
    assert await User.get(PydanticObjectId(alice["id"])) is not None

    # 3. Valid deletion returns 204 empty body and cascades all user data
    del_resp = await client.request(
        "DELETE",
        "/api/v1/auth/users/me",
        headers=alice["headers"],
        json={"password": alice["password"]},
    )
    assert del_resp.status_code == 204
    assert del_resp.content == b""

    # Active access token revoked
    me_after = await client.get("/api/v1/auth/users/me", headers=alice["headers"])
    assert me_after.status_code == 401

    alice_id = alice["id"]
    assert await User.get(PydanticObjectId(alice_id)) is None
    assert await Post.find(Post.owner_id == alice_id).count() == 0
    assert await Media.find(Media.owner_id == alice_id).count() == 0
    assert await Comment.find(Comment.user_id == alice_id).count() == 0
    assert await Comment.find(Comment.post_id == alice_post_id).count() == 0
    assert await PostLike.find(PostLike.user_id == alice_id).count() == 0
    assert await PostLike.find(PostLike.post_id == alice_post_id).count() == 0
    assert await Bookmark.find(Bookmark.user_id == alice_id).count() == 0
    assert (
        await UserFollows.find(
            {"$or": [{"follower_id": alice_id}, {"following_id": alice_id}]}
        ).count()
        == 0
    )
    assert (
        await UserBlocks.find(
            {"$or": [{"blocker_id": alice_id}, {"blocked_id": alice_id}]}
        ).count()
        == 0
    )
    assert await Story.find(Story.owner_id == alice_id).count() == 0
    assert await StoryView.find(StoryView.story_id == story_id).count() == 0
    assert await StoryReaction.find(StoryReaction.story_id == story_id).count() == 0
    assert await Message.find(Message.sender_id == alice_id).count() == 0
    assert (
        await Notification.find(
            {"$or": [{"recipient_id": alice_id}, {"actor_id": alice_id}]}
        ).count()
        == 0
    )

    # Conversation cleaned: Alice removed, Bob remains with Bob's message intact
    conv_after = await Conversation.get(PydanticObjectId(conv_id))
    assert conv_after is not None
    assert conv_after.participants == [bob["id"]]
    remaining_msgs = await Message.find(Message.conversation_id == conv_id).to_list()
    assert len(remaining_msgs) == 1
    assert remaining_msgs[0].sender_id == bob["id"]

    # Bob's follow counters decremented cleanly
    bob_after = await User.get(PydanticObjectId(bob["id"]))
    assert bob_after is not None
    assert bob_after.followers_count == 0
    assert bob_after.following_count == 0

    # Hashtag count decremented
    tag = await Hashtag.find_one(Hashtag.name == "erasuretest")
    assert tag is not None
    assert tag.post_count == 0

    # Cloudinary assets destroyed for both post media and story media
    destroyed_ids = {item["public_id"] for item in mock_external_services["destroyed_assets"]}
    assert post_media["public_id"] in destroyed_ids
    assert story_media["public_id"] in destroyed_ids
