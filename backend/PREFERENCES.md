# Backend Development Preferences

This document outlines the strict architectural and coding standards for the backend of this project. AI agents and developers must adhere to these guidelines to ensure consistency, maintainability, and scalability.

## 1. Directory Structure

The backend follows a **feature-based** directory structure. Each major feature (e.g., posts, discovery, messaging) is encapsulated in its own directory within `app/`.

```text
backend/app/
├── core/               # Centralized logic (auth, db, config, errors, media)
├── <feature_name>/     # Feature-specific directory
│   ├── __init__.py
│   ├── models.py       # Database models (Beanie/ODM)
│   ├── routes.py       # FastAPI router and endpoints
│   ├── schemas.py      # Pydantic request/response schemas
│   ├── services.py     # Business logic
│   └── dependencies.py # Feature-specific dependencies (optional)
└── main.py             # App entry point
```

### Centralized Core
Always place shared logic in `app/core/`:
- `config.py`: Application settings and environment variables.
- `errors.py`: Custom exceptions and global exception handlers.
- `middleware.py`: Global middleware (CORS, logging, etc.).
- `db/`: Database connection and client initialization.

## 2. Separation of Concerns

Strict adherence to the following roles is required:

### Routes (`routes.py`)
- **Responsibility**: HTTP interface, request validation (via schemas), and response formatting.
- **Constraints**:
    - Use FastAPI `APIRouter`.
    - Inject dependencies (like `get_current_user`) at the endpoint level.
    - **No business logic**. Call methods from `services.py`.
    - Map service results to Pydantic response models.

### Services (`services.py`)
- **Responsibility**: Business logic, data manipulation, and coordination between different models/features.
- **Constraints**:
    - Encapsulate logic within classes (e.g., `PostService`).
    - Raise custom exceptions from `app/core/errors.py` when business rules are violated.
    - Handle complex operations (e.g., processing hashtags, sending notifications).

### Models (`models.py`)
- **Responsibility**: Database schema definitions.
- **Constraints**:
    - Use Beanie `Document` for MongoDB collections.
    - Use type hinting for all fields.

### Schemas (`schemas.py`)
- **Responsibility**: Data validation and serialization.
- **Constraints**:
    - Use Pydantic `BaseModel`.
    - Separate `Request` and `Response` models.

## 3. Coding Style

### Type Hinting
All functions, methods, and variables must be strictly type-hinted.
```python
async def get_user_posts(user_id: str, limit: int = 10) -> List[Post]:
    ...
```

### Docstrings
Provide descriptive docstrings for all classes and functions following the Google style or similar.
```python
def extract_hashtags(text: str) -> List[str]:
    """
    Extracts hashtags from a given string.

    Args:
        text: The string to parse.

    Returns:
        A list of unique hashtags found in the text.
    """
```

### PEP 8
Follow PEP 8 standards strictly (indentation, naming conventions, imports).

## 4. Error Handling

Do **not** raise generic `HTTPException` within services. Use the centralized error handling pattern:

1.  **Define** a custom exception in `app/core/errors.py`.
2.  **Register** the exception with a handler in `register_exceptions(app: FastAPI)`.
3.  **Raise** the custom exception in your service logic.

**Example Service Logic:**
```python
if not post:
    raise PostNotFoundException()
```

**Example Centralized Error Definition:**
```python
class PostNotFoundException(WeTalkException):
    """Exception raised when a post is not found."""
    pass

# In register_exceptions
app.add_exception_handler(
    PostNotFoundException,
    create_exception_handler(
        status_code=status.HTTP_404_NOT_FOUND,
        initial_detail={
            "message": "Post not found",
            "error_code": "post_not_found",
            "resolution": "Check the post ID",
        },
    ),
)
```

## 5. Technical Examples for AI Agents

### Recommended Route Pattern
```python
@router.post("/", status_code=status.HTTP_201_CREATED, response_model=PostResponse)
async def create_post(
    req: CreatePostRequest,
    current_user: User = Depends(get_current_user)
) -> PostResponse:
    service = PostService()
    new_post = await service.create_post(user_id=str(current_user.id), req=req)
    return PostResponse(**new_post.model_dump())
```

### Recommended Service Pattern
```python
class PostService:
    async def create_post(self, user_id: str, req: CreatePostRequest) -> Post:
        # Validation
        if not req.caption:
            raise ContentValidationException("Caption cannot be empty")

        # Logic
        new_post = Post(owner_id=user_id, caption=req.caption)
        await new_post.save()
        return new_post
```
