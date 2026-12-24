"""Oblici podataka koje API prima i vraća.

U Pythonu su nazivi snake_case, a u JSON-u camelCase (liked_by_me → likedByMe),
da odgovaraju tipovima u frontend/app/src/types.ts.
"""
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel


class Schema(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class NewUser(Schema):
    username: str = Field(pattern=r"^[a-z0-9_]{3,30}$")
    email: str = Field(max_length=255, pattern=r"^[^@\s\x00]+@[^@\s\x00]+\.[^@\s\x00]+$")
    password: str = Field(min_length=8)

    @field_validator("username", "email", mode="before")
    @classmethod
    def lowercase(cls, value):
        """Amar i amar su isti nalog."""
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, value: str) -> str:
        if len(value.encode()) > 72:
            raise ValueError("Lozinka može imati najviše 72 bajta")
        return value


class Token(BaseModel):
    """snake_case, jer tako propisuje OAuth2 (i traži Swagger)."""
    access_token: str
    token_type: str = "bearer"


class User(Schema):
    id: UUID
    username: str


class Song(Schema):
    id: str
    title: str
    artist: str
    album: str | None = None
    cover_url: str | None = None
    genres: list[str] = []
    liked_by_me: bool = False


class SongDetails(Song):
    like_count: int
    play_count: int


class SongEvent(Schema):
    """Pjesma i kad je lajkovana ili slušana (tabovi na profilu)."""
    song: Song
    when: datetime


class Post(Schema):
    id: UUID
    author: User
    song: Song
    caption: str
    created_at: datetime
    like_count: int = 0
    comment_count: int = 0
    liked_by_me: bool = False


class NewPost(Schema):
    song_id: str
    caption: str = Field("", max_length=300)


class Comment(Schema):
    id: UUID
    author: User
    text: str
    created_at: datetime


class NewComment(Schema):
    text: str = Field(min_length=1, max_length=500)


class NowListening(Schema):
    friend: User
    song: Song | None  # None = ne sluša sada, prikazuje se last_seen
    last_seen: datetime


class NewPlaylist(Schema):
    name: str = Field(min_length=1, max_length=60)

    @field_validator("name", mode="before")
    @classmethod
    def trim(cls, value):
        return value.strip() if isinstance(value, str) else value


class PlaylistSummary(Schema):
    id: UUID
    name: str
    song_count: int
    covers: list[str]  # do 4 omota za sličicu liste
    contains_song: bool = False  # za prozor "Dodaj u plej-listu"


class Playlist(Schema):
    id: UUID
    name: str
    owner: User
    songs: list[Song]


class GenreScore(Schema):
    name: str
    score: int


class Profile(Schema):
    user: User
    display_name: str | None
    bio: str | None
    followers: int
    following: int
    like_count: int
    play_count: int
    post_count: int
    followed_by_me: bool
    top_genres: list[GenreScore]


class ProfileEdit(Schema):
    """Prazno polje briše vrijednost. Dužine su iste kao kolone u Postgresu."""
    display_name: str | None = Field(None, max_length=100)
    bio: str | None = Field(None, max_length=300)

    @field_validator("display_name", mode="before")
    @classmethod
    def one_line(cls, value):
        return " ".join(value.replace("\x00", "").split()) or None if isinstance(value, str) else value

    @field_validator("bio", mode="before")
    @classmethod
    def trim(cls, value):
        """Nul-znak se izbacuje: Postgres ga ne prima u tekstu."""
        return value.replace("\x00", "").strip() or None if isinstance(value, str) else value


class TasteMatch(Schema):
    match_percent: int
    common_songs: int
    common_artists: int
    common_friends: int


class SimilarUser(Schema):
    user: User
    match_percent: int


class SuggestedUser(Schema):
    user: User
    mutual: int
    via: list[str]  # do 3 username-a: "prate ga haris i ena"


class FollowingSong(Schema):
    song: Song
    people: int  # koliko ljudi koje pratim voli pjesmu
    via: list[str]  # do 2 username-a: "haris, ena i još 2"


class Artist(Schema):
    id: str
    name: str
    image_url: str | None


class SearchResult(Schema):
    songs: list[Song]
    artists: list[Artist]
    users: list[User]


class Preview(Schema):
    preview_url: str | None
