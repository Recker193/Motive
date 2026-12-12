"""Authentication request and token schemas."""

from pydantic import BaseModel, EmailStr, Field, field_validator


class RegisterRequest(BaseModel):
    username: str = Field(
        min_length=3,
        max_length=30,
        pattern=r"^[A-Za-z0-9_]+$",
        examples=["demo_artist"],
    )
    email: EmailStr
    password: str = Field(min_length=8, max_length=72, examples=["demo1234"])
    display_name: str | None = Field(default=None, min_length=1, max_length=80)

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        # Usernames are stored in lower case so /users/Demo and /users/demo match.
        return value.strip().lower()

    @field_validator("password")
    @classmethod
    def check_bcrypt_length(cls, value: str) -> str:
        # bcrypt only accepts 72 bytes, and some characters use more than one
        # byte. Check bytes, not just characters, so hashing cannot fail later.
        if len(value.encode("utf-8")) > 72:
            raise ValueError("password must be at most 72 bytes")
        return value


class LoginRequest(BaseModel):
    # The username field also accepts an email address.
    username: str = Field(min_length=1, max_length=255, examples=["demo"])
    password: str = Field(min_length=1, max_length=72, examples=["demo1234"])


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
