from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class HashtagResponse(BaseModel):
    id: str = Field(alias="_id")
    name: str
    post_count: int

    model_config = ConfigDict(populate_by_name=True)


class LocationCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)


class CustomLocationRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    address: Optional[str] = Field(default=None, max_length=300)
    city: Optional[str] = Field(default=None, max_length=100)
    state: Optional[str] = Field(default=None, max_length=100)
    country: Optional[str] = Field(default=None, max_length=100)
    latitude: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(default=None, ge=-180.0, le=180.0)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("name cannot be blank")
        return cleaned


class LocationResponse(BaseModel):
    id: str = Field(alias="_id")
    name: str
    latitude: float
    longitude: float
    address: Optional[str] = None

    model_config = ConfigDict(populate_by_name=True, from_attributes=True)

    @model_validator(mode="before")
    @classmethod
    def parse_geolocation(cls, data: Any) -> Any:
        # Check if data is a Beanie Document or object with coordinates
        if hasattr(data, "location") and hasattr(data.location, "coordinates"):
            coords = data.location.coordinates
            if len(coords) >= 2:
                return {
                    "_id": str(data.id),
                    "name": data.name,
                    "longitude": coords[0],
                    "latitude": coords[1],
                    "address": getattr(data, "address", None),
                }
        elif isinstance(data, dict) and isinstance(data.get("location"), dict):
            coords = data["location"].get("coordinates", [])
            if len(coords) >= 2:
                return {
                    "_id": str(data.get("_id", data.get("id"))),
                    "name": data.get("name"),
                    "longitude": coords[0],
                    "latitude": coords[1],
                    "address": data.get("address"),
                }
        return data


class UserSearchResponse(BaseModel):
    id: str = Field(alias="_id")
    username: str
    full_name: str
    avatar_url: Optional[str] = None
    is_following: bool = False

    model_config = ConfigDict(populate_by_name=True)


class SuggestedUserResponse(BaseModel):
    id: str
    username: str
    full_name: str
    avatar_url: Optional[str] = None
    followers_count: int = 0


class ReverseGeocodeResponse(BaseModel):
    name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: Optional[str] = None