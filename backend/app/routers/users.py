"""Profil, praćenje i preporuke ljudi. Korisnik je u adresi po username-u, koji se ne mijenja."""
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app import services
from app.deps import CurrentUser, TargetUser
from app.repositories import cassandra_repo, neo4j_repo
from app.schemas import Post, Profile, ProfileEdit, SimilarUser, SongEvent, SuggestedUser, TasteMatch, User

router = APIRouter(tags=["korisnici"])
Limit = Annotated[int, Query(ge=1, le=100)]


def _profile(me: dict, user: dict) -> Profile:
    """Jedini ekran koji čita iz sve tri baze."""
    return Profile(
        user=User(id=user["id"], username=user["username"]),
        display_name=user["display_name"], bio=user["bio"],            # Postgres
        **neo4j_repo.follow_counts(user["id"]),                        # Neo4j
        followed_by_me=neo4j_repo.is_following(me["id"], user["id"]),
        top_genres=neo4j_repo.top_genres(user["id"]),
        **cassandra_repo.user_stats(user["id"]),                       # Cassandra
    )


@router.get("/me")
def my_profile(me: CurrentUser) -> Profile:
    return _profile(me, me)


@router.put("/me")
def edit_my_profile(me: CurrentUser, body: ProfileEdit) -> Profile:
    """Ime za prikaz i bio. Username se ne mijenja (kopiran je u objave i feedove)."""
    return _profile(me, services.update_profile(me, body.display_name, body.bio))


@router.get("/users/{username}")
def profile(me: CurrentUser, user: TargetUser) -> Profile:
    return _profile(me, user)


@router.get("/users/{username}/posts")
def posts(me: CurrentUser, user: TargetUser, limit: Limit = 30) -> list[Post]:
    return services.posts(me, cassandra_repo.posts_by_user(user["id"], limit), author=user)


@router.get("/users/{username}/likes")
def likes(me: CurrentUser, user: TargetUser, limit: Limit = 30) -> list[SongEvent]:
    return services.song_events(me, cassandra_repo.liked_songs(user["id"], limit))


@router.get("/users/{username}/history")
def history(me: CurrentUser, user: TargetUser, limit: Limit = 30) -> list[SongEvent]:
    return services.song_events(me, cassandra_repo.history(user["id"], limit))


@router.get("/users/{username}/taste-match")
def taste_match(me: CurrentUser, user: TargetUser) -> TasteMatch:
    return TasteMatch(**neo4j_repo.taste_match(me["id"], user["id"]))


@router.get("/users/{username}/followers")
def followers(user: TargetUser) -> list[User]:
    return neo4j_repo.followers(user["id"])


@router.get("/users/{username}/following")
def following(user: TargetUser) -> list[User]:
    return neo4j_repo.following(user["id"])


@router.post("/users/{username}/follow", status_code=204)
def follow(me: CurrentUser, user: TargetUser) -> None:
    if user["id"] == me["id"]:
        raise HTTPException(400, "Ne možeš pratiti sebe")
    services.follow(me, user)


@router.delete("/users/{username}/follow", status_code=204)
def unfollow(me: CurrentUser, user: TargetUser) -> None:
    if user["id"] == me["id"]:  # inače bi iz mog feeda nestale moje objave
        raise HTTPException(400, "Ne možeš otpratiti sebe")
    services.unfollow(me, user)


@router.get("/recommendations/users")
def similar_users(me: CurrentUser) -> list[SimilarUser]:
    """Ljudi sličnog muzičkog ukusa koje još ne pratim."""
    return [SimilarUser(user=User(**{k: r[k] for k in ("id", "username")}), match_percent=r["match_percent"])
            for r in neo4j_repo.similar_users(me["id"])]


@router.get("/recommendations/friends")
def friends_of_friends(me: CurrentUser) -> list[SuggestedUser]:
    """Prijatelji prijatelja koje još ne pratim."""
    return [SuggestedUser(user=User(id=r["id"], username=r["username"]), mutual=r["mutual"], via=r["via"])
            for r in neo4j_repo.friends_of_friends(me["id"])]
