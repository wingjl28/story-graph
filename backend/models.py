from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, List
from datetime import datetime


class StoryGraph(BaseModel):
    id: int
    title: str
    description: Optional[str]
    created_at: datetime

class StoryGraphCreate(BaseModel):
    title: str
    description: Optional[str] = None

class StoryGraphUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None


class NodeTag(BaseModel):
    id: int
    name: str
    color: str

# graph_id in HTTP request/response maps to story_graph_id in DB
class TagCreate(BaseModel):
    name: str
    color: str = '#a78bfa'
    scope: str = 'shared'
    graph_id: Optional[int] = None  # HTTP param; maps to story_graph_id in DB

class TagUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None
    scope: Optional[str] = None
    graph_id: Optional[int] = None  # HTTP param; maps to story_graph_id in DB

class Tag(BaseModel):
    id: int
    name: str
    color: str
    scope: str = 'shared'
    graph_id: Optional[int] = None  # HTTP param; maps to story_graph_id in DB
    count: int


class NodeTypeCreate(BaseModel):
    name: str
    color: str = "#6366f1"
    font_color: Optional[str] = None
    description: Optional[str] = None
    is_date_type: bool = False
    scope: str = 'shared'
    graph_id: Optional[int] = None  # HTTP param; maps to story_graph_id in DB


class NodeTypeUpdate(BaseModel):
    name: Optional[str] = None
    color: Optional[str] = None
    font_color: Optional[str] = None
    description: Optional[str] = None
    is_date_type: Optional[bool] = None
    scope: Optional[str] = None
    graph_id: Optional[int] = None  # HTTP param; maps to story_graph_id in DB


class NodeType(BaseModel):
    id: int
    name: str
    color: str
    font_color: Optional[str] = None
    description: Optional[str] = None
    is_date_type: bool = False
    scope: str = 'shared'
    graph_id: Optional[int] = None  # HTTP param; maps to story_graph_id in DB
    created_at: datetime


class RelativeSchedule(BaseModel):
    start: float = Field(default=0, ge=-1000000, le=1000000, allow_inf_nan=False)
    duration: float = Field(default=1, ge=0, le=1000000, allow_inf_nan=False)


class NodeCreate(BaseModel):
    schedule: Optional[RelativeSchedule] = None
    name: str
    type_id: int
    graph_id: int = 1  # HTTP param; maps to story_graph_id in DB
    description: Optional[str] = None
    metadata: Dict[str, Any] = {}
    date: Optional[str] = None
    tag_ids: List[int] = []


class NodeUpdate(BaseModel):
    schedule: Optional[RelativeSchedule] = None
    name: Optional[str] = None
    type_id: Optional[int] = None
    description: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None
    date: Optional[str] = None
    tag_ids: Optional[List[int]] = None


class Node(BaseModel):
    schedule: Optional[RelativeSchedule] = None
    id: int
    name: str
    type_id: int
    graph_id: int = 1  # HTTP key; maps to story_graph_id in DB
    type_name: str
    type_color: str
    type_is_date_type: bool
    description: Optional[str]
    metadata: Dict[str, Any]
    date: Optional[str]
    created_at: datetime
    tags: List[NodeTag] = []


class RelType(BaseModel):
    label: str
    color: str
    count: int


class RelTypeUpdate(BaseModel):
    color: str


class RelationshipCreate(BaseModel):
    source_id: int
    target_id: int
    label: str
    notes: Optional[str] = None
    metadata: Dict[str, Any] = {}
    start_date: Optional[str] = None
    end_date: Optional[str] = None


class RelationshipUpdate(BaseModel):
    label: Optional[str] = None
    notes: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None


# ── Collaboration / invite schemas (Phase 2) ──────────────────────────────

class CollaboratorOut(BaseModel):
    user_id: int
    email: str
    display_name: Optional[str]
    role: str


class OwnerOut(BaseModel):
    user_id: int
    email: str
    display_name: Optional[str]


class PendingInviteOut(BaseModel):
    email: str
    role: str


class CollaboratorsResponse(BaseModel):
    owner: OwnerOut
    collaborators: List[CollaboratorOut]
    pending: List[PendingInviteOut]


class InviteIn(BaseModel):
    email: str
    role: str  # must be 'editor' or 'viewer'; validated in endpoint


class RolePatch(BaseModel):
    role: str  # must be 'editor' or 'viewer'; validated in endpoint


# ── Relationships ──────────────────────────────────────────────────────────

class Relationship(BaseModel):
    id: int
    source_id: int
    source_name: str
    source_type_color: str
    target_id: int
    target_name: str
    target_type_color: str
    label: str
    rel_color: str
    notes: Optional[str]
    metadata: Dict[str, Any]
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    created_at: datetime
