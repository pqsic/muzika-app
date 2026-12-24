"""Feed, objave, lajkovi objava i komentari."""
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query

from app import services
from app.deps import CurrentUser, TargetPostId, get_song
from app.repositories import cassandra_repo
from app.schemas import Comment, NewComment, NewPost, NowListening, Post, User

router = APIRouter(tags=["objave"])


@router.get("/feed")
def feed(
    me: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    before: Annotated[UUID | None, Query(description="id zadnje objave sa prethodne strane")] = None,
) -> list[Post]:
    if before and before.version != 1:
        raise HTTPException(422, "before mora biti id objave")
    return services.posts(me, cassandra_repo.feed(me["id"], limit, before))


@router.get("/now-listening")
def now_listening(me: CurrentUser) -> list[NowListening]:
    return services.now_listening(me)


@router.post("/posts", status_code=201)
def create_post(me: CurrentUser, body: NewPost) -> Post:
    return services.create_post(me, get_song(body.song_id), body.caption.strip())


@router.delete("/posts/{post_id}", status_code=204)
def delete_post(me: CurrentUser, post_id: UUID) -> None:
    """Samo svoju objavu; za tuđu je odgovor isti kao za nepostojeću."""
    if post_id.version != 1 or not services.delete_post(me, post_id):
        raise HTTPException(404, "Objava ne postoji")


@router.post("/posts/{post_id}/like", status_code=204)
def like(me: CurrentUser, post_id: TargetPostId) -> None:
    cassandra_repo.add_post_like(me, post_id, services.now())


@router.delete("/posts/{post_id}/like", status_code=204)
def unlike(me: CurrentUser, post_id: TargetPostId) -> None:
    cassandra_repo.remove_post_like(me["id"], post_id)


@router.get("/posts/{post_id}/likes")
def likes(post_id: TargetPostId, limit: Annotated[int, Query(ge=1, le=200)] = 100) -> list[User]:
    """Ko je lajkovao objavu, po abecedi"""
    rows = cassandra_repo.post_likers(post_id, limit)
    return sorted((User(id=r.user_id, username=r.username) for r in rows), key=lambda u: u.username)


@router.get("/posts/{post_id}/comments")
def comments(
    post_id: TargetPostId,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    before: Annotated[UUID | None, Query(description="id najstarijeg komentara sa prethodne strane")] = None,
) -> list[Comment]:
    """Najnovija strana komentara (ili starija od `before`), od najstarijeg ka najnovijem."""
    if before and before.version != 1:
        raise HTTPException(422, "before mora biti id komentara")
    return [Comment(id=r.comment_id, author=User(id=r.author_id, username=r.author_name), text=r.text,
                    created_at=cassandra_repo.time_of(r.comment_id)) for r in cassandra_repo.comments(post_id, limit, before)]


@router.post("/posts/{post_id}/comments", status_code=201)
def add_comment(me: CurrentUser, post_id: TargetPostId, body: NewComment) -> Comment:
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Komentar je prazan")
    comment_id = cassandra_repo.add_comment(post_id, me, text, services.now())
    return Comment(id=comment_id, author=User(id=me["id"], username=me["username"]), text=text,
                   created_at=cassandra_repo.time_of(comment_id))


@router.delete("/posts/{post_id}/comments/{comment_id}", status_code=204)
def delete_comment(me: CurrentUser, post_id: TargetPostId, comment_id: UUID) -> None:
    """Svoj komentar, ili bilo koji na svojoj objavi; za tuđi je odgovor isti kao za nepostojeći."""
    if comment_id.version != 1 or not services.delete_comment(me, post_id, comment_id):
        raise HTTPException(404, "Komentar ne postoji")
