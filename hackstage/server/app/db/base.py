"""Declarative base: the parent class of every database model."""

from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

# Predictable constraint names. Without this, PostgreSQL and SQLite invent
# different names and Alembic cannot drop or alter them later.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """All ORM models inherit from this class.

    For a C++ developer: this is like an abstract base struct that also holds
    the schema metadata (the table definitions) used by Alembic and `create_all`.
    """

    metadata = MetaData(naming_convention=NAMING_CONVENTION)
