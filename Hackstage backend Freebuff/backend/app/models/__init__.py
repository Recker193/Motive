"""Import all models so SQLAlchemy knows every table and relationship."""

from app.models.asset import Asset
from app.models.like import Like
from app.models.organise import AssetMeta, Folder, Task
from app.models.post import Post
from app.models.project import Project
from app.models.user import User

__all__ = ["User", "Project", "Asset", "Post", "Like", "Folder", "Task", "AssetMeta"]
