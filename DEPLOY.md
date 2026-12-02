# Deploy PromptCraft on AWS (free plan) - step by step

You will run the whole app on **one AWS EC2 server** with Docker:

```
https://yourname.duckdns.org
        │
   EC2 server (Ubuntu, t3.small)
   ├── Caddy       website + free HTTPS certificate
   ├── Django      API (AI, login, files)
   ├── PostgreSQL  database
   └── scheduler   daily cleanup job
```

Cost: about **$20/month**, paid from the AWS free-plan credits (up to $200 / 6 months).
Time: about **45 minutes** the first time.

---

## Step 1 - Put the latest code on GitHub
The server downloads your code from **https://github.com/varshith125/promptcraft** (branch `main`),
so push your latest changes there first: `git push`.

## Step 2 - Create an AWS account (free plan)
1. Go to **https://aws.amazon.com/free** → **Create a free account**.
2. Choose the **Free plan** when asked. AWS asks for a card, but the free plan doesn't charge it.
3. After signing in, search **Budgets** in the top search bar → **Create budget** →
   **Zero spend budget** → enter your email → **Create**.
   (You get an email if anything ever starts costing real money.)

## Step 3 - Create the server (EC2)
1. In the top-right corner pick a **region** near you (e.g. *Asia Pacific (Mumbai)*). Keep using the same one.
2. Search **EC2** → **Launch instance**.
3. Fill in:
   | Field | Value |
   |---|---|
   | Name | `promptcraft` |
   | OS image | **Ubuntu Server 24.04 LTS** |
   | Instance type | **t3.small** (it says "Free tier eligible"; use t3.micro only if t3.small isn't offered) |
   | Key pair | **Create new key pair** → name `promptcraft-key` → *Create* (a `.pem` file downloads - keep it safe) |
   | Network settings | ✅ Allow SSH traffic from **Anywhere** · ✅ Allow **HTTPS** traffic · ✅ Allow **HTTP** traffic |

   SSH is needed for the browser terminal in step 6 (it connects from AWS's network, so "My IP" would
   block it). It stays safe: Ubuntu on EC2 only accepts your key, never passwords.
   | Storage | **20** GiB, gp3 |
4. Click **Launch instance**.

## Step 4 - Give the server a fixed address (Elastic IP)
1. EC2 left menu → **Elastic IPs** → **Allocate Elastic IP address** → **Allocate**.
2. Select it → **Actions → Associate Elastic IP address** → choose the `promptcraft` instance → **Associate**.
3. Write down the IP address (e.g. `13.233.10.20`).

## Step 5 - Get a free web address (DuckDNS)
1. Go to **https://www.duckdns.org** and sign in (Google or GitHub).
2. Type a name, e.g. `promptcraft-varshith` → **add domain**.
3. In **current ip**, enter your Elastic IP from step 4 → **update ip**.
4. Your address is now `promptcraft-varshith.duckdns.org`.
   (A domain you buy works the same way: add an **A record** pointing to the Elastic IP.)

## Step 6 - Open a terminal on the server
EC2 → **Instances** → select `promptcraft` → **Connect** → **EC2 Instance Connect** → **Connect**.
A black terminal opens in your browser. Type the commands below there.

## Step 7 - Download your code
Your repository is private, so give the server read-only access with a **deploy key**:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C promptcraft-ec2
cat ~/.ssh/github_deploy.pub
```
Copy the line that starts with `ssh-ed25519`. On GitHub: your repository → **Settings → Deploy keys →
Add deploy key** → title `AWS server` → paste → leave "Allow write access" **unticked** → **Add key**.

Back in the server terminal:
```bash
printf "Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  StrictHostKeyChecking accept-new\n" >> ~/.ssh/config
git clone git@github.com:varshith125/promptcraft.git
cd promptcraft
```

## Step 8 - Install Docker (one time)
```bash
bash deploy/setup-server.sh
exit
```
Reconnect (step 6), then: `cd promptcraft`

## Step 9 - Add your settings and keys
```bash
cp deploy/.env.example deploy/.env
openssl rand -hex 24      # copy this for POSTGRES_PASSWORD
openssl rand -hex 40      # copy this for SECRET_KEY
nano deploy/.env
```
In the editor fill in: `DOMAIN` (from step 5, without https://), `POSTGRES_PASSWORD`, `SECRET_KEY`,
`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GOOGLE_CLIENT_ID`
(the same values as in your laptop's `BACKEND/.env`).
Save: **Ctrl + O**, **Enter**, then exit: **Ctrl + X**.

## Step 10 - Allow Google sign-in on the new address
Google Cloud Console → **Google Auth Platform → Clients** → your web client →
**Authorized JavaScript origins → Add URI** → `https://promptcraft-varshith.duckdns.org` → **Save**.

## Step 11 - Start the website
```bash
bash deploy/deploy.sh
```
The first build takes 3-6 minutes. Then open **https://YOUR-DOMAIN** in your browser. 🎉

Optional - create an admin login for `/admin`:
```bash
docker compose -f docker-compose.prod.yml --env-file deploy/.env exec backend python manage.py createsuperuser
```

---

## Everyday tasks

| Task | Command (on the server, inside the project folder) |
|---|---|
| Update after pushing new code | `bash deploy/deploy.sh` |
| See if everything is running | `docker compose -f docker-compose.prod.yml --env-file deploy/.env ps` |
| See backend errors | `docker compose -f docker-compose.prod.yml --env-file deploy/.env logs backend --tail 50` |
| Back up the database | `bash deploy/backup.sh` |
| Restart everything | `docker compose -f docker-compose.prod.yml --env-file deploy/.env restart` |

## If something goes wrong

| Problem | Fix |
|---|---|
| Browser can't open the site | Check the security group allows HTTP + HTTPS (step 3) and DuckDNS has the right IP (step 5). |
| "Your connection is not private" right after deploying | Wait 1-2 minutes for the HTTPS certificate, then refresh. |
| `502 Bad Gateway` | The backend is still starting; wait 30 s. Otherwise check the backend logs. |
| Google button says the origin is not allowed | Add your `https://` address in Google Cloud (step 10) and wait a few minutes. |
| `deploy/.env still has 'change-me' values` | Fill in POSTGRES_PASSWORD and SECRET_KEY (step 9). |

## Before the 6-month free plan ends
1. Run `bash deploy/backup.sh` and download the backup to your laptop
   (`scp -i promptcraft-key.pem ubuntu@YOUR_IP:~/promptcraft/deploy/backups/FILE .`).
2. Then either **upgrade the AWS account to the paid plan** (about $20/month for this setup)
   or move the app to another server - the same Docker files work anywhere.
