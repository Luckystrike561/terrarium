"""The office character's clips, and which seated clips a seat of each pose
plays: the Godot scene picks one by what the seat's agent does, and the
contact proof samples every one a seat can play there."""

from .sitters import DESK_POSE, LOUNGE_POSE

WALK = "walk"
IDLE = "idle"
RAISE_HAND = "raise_hand"
TYPE = "type"
READ = "read"
SIT = "sit"
SIT_RAISE_HAND = "sit_raise_hand"

KEYBOARD_CLIPS = (TYPE, READ)
"""Clips whose hands are on the keys: a workstation's only."""
REST_CLIPS = (SIT, SIT_RAISE_HAND)
"""Clips whose hands are off the keys, which any seat plays."""
POSE_CLIPS = {DESK_POSE: KEYBOARD_CLIPS + REST_CLIPS, LOUNGE_POSE: REST_CLIPS}
SEATED_CLIPS = KEYBOARD_CLIPS + REST_CLIPS
