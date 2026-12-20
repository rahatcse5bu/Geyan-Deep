# জ্ঞানদীপ ইংরেজি কোচিং সেন্টার

| Folder | What it is | Local address |
| --- | --- | --- |
| `backend` | NestJS API, MongoDB | http://localhost:4100/api |
| `admin` | Admin panel (English) | http://localhost:3200 |
| `web` | Student site and exams (Bangla) | http://localhost:3100 |

## Run it on this computer

```sh
npm install          # first time only
npm run db           # terminal 1: local database, data is kept in backend/.data
npm run dev          # terminal 2: backend, admin and web
```

On a new computer, first copy `backend/.env.example` to `backend/.env` and fill it in.
The admin email and password are `ADMIN_EMAIL` and `ADMIN_PASSWORD` in that file. Change them there, then restart the backend.

`npm test` runs the API tests against a temporary database, and the tests for pasted questions and student lists.

## Put it online

1. Create a MongoDB database (Atlas, for example) with backups turned on.
2. Run `backend` (`npm run build`, then `npm start`) with `MONGO_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `NODE_ENV=production`. Use a new secret and password. Run one copy of it: login limits are counted in memory.
3. Build `admin` and `web` with `BACKEND_URL` set to the backend's address.
4. Build `admin` with `NEXT_PUBLIC_WEB_URL` set to the student site's address. Exam links and WhatsApp messages use it.

Steps 3 and 4 are read when building, so rebuild after changing them. Both sites need HTTPS, or logins will not stick.

## Private student PDFs

Set `PIN_EXPORT_KEY` on the backend before issuing PINs. Generate a separate key with `openssl rand -hex 32` and keep it stable across deployments. Store it in the backend environment only. Without this key, student login still works and PIN exports are disabled.

In **Students**, filter the list, choose **PDF with PINs** and confirm the admin password. Keep the file private. The regular list PDF and CSV omit PINs.

Each new or reset PIN gets an encrypted copy for export. Earlier records and copies encrypted with a different key show **Unavailable**. To issue a replacement, open the student profile and choose **New PIN**. This invalidates the previous PIN, so send the new one privately to the guardian.
