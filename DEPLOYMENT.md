# Deployment Instructions

## Backend (Koyeb)

1. **Prerequisites:**
   - A Koyeb account.
   - MongoDB database (e.g., MongoDB Atlas).
   - Redis instance (e.g., Upstash or Redis Cloud).
   - Cloudinary account for media storage.

2. **Deployment Steps:**
   - Create a new Service on Koyeb.
   - Connect your GitHub repository.
   - Set the **Build Command** to: `pip install -r requirements.txt`
   - Set the **Run Command** to: `./start.sh` (ensure `start.sh` is executable).
   - Add the following **Environment Variables**:
     - `MONGODB_URL`: Your MongoDB connection string.
     - `DB_NAME`: `wetalk` (or your preferred name).
     - `SECRET_KEY`: A long random string.
     - `ALGORITHM`: `HS256`
     - `ACCESS_TOKEN_EXPIRE_MINUTES`: `30`
     - `REFRESH_TOKEN_EXPIRE_MINUTES`: `10080`
     - `REDIS_HOST`: Your Redis host.
     - `REDIS_PORT`: Your Redis port.
     - `REDIS_USERNAME`: Your Redis username.
     - `REDIS_PASSWORD`: Your Redis password.
     - `DOMAIN_NAME`: Your backend domain (e.g., `https://your-api.koyeb.app`).
     - `FRONTEND_DOMAIN_NAME`: Your frontend domain (e.g., `https://your-app.vercel.app`).
     - `CLOUDINARY_CLOUD_NAME`: Your Cloudinary cloud name.
     - `CLOUDINARY_API_KEY`: Your Cloudinary API key.
     - `CLOUDINARY_API_SECRET`: Your Cloudinary API secret.
     - `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SERVER`, etc.: For email functionality.

## Frontend (Vercel)

1. **Prerequisites:**
   - A Vercel account.

2. **Deployment Steps:**
   - Import your GitHub repository into Vercel.
   - Set the **Root Directory** to `frontend`.
   - Vercel should automatically detect Next.js.
   - Add the following **Environment Variable**:
     - `NEXT_PUBLIC_API_URL`: Your backend API URL (e.g., `https://your-api.koyeb.app/api/v1`).
   - Click **Deploy**.

## Post-Deployment

- Ensure that the `FRONTEND_DOMAIN_NAME` in the backend matches the actual Vercel URL.
- Ensure that `NEXT_PUBLIC_API_URL` in the frontend matches the actual Koyeb URL.
