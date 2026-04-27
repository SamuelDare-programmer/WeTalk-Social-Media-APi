import asyncio
from motor.motor_asyncio import AsyncIOMotorClient
import os

async def main():
    mongo_uri = os.getenv("MONGODB_URL", "mongodb://localhost:27017/wetalk")
    client = AsyncIOMotorClient(mongo_uri)
    db = client.get_database()
    users = await db.users.find().to_list(10)
    for u in users:
        print(f"User: {u.get('username')} / {u.get('email')}")

if __name__ == "__main__":
    asyncio.run(main())
