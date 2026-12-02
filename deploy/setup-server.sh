#!/bin/bash
# One-time setup of a fresh Ubuntu server (AWS EC2): Docker, Git, swap memory.
# Run once:  bash deploy/setup-server.sh   then log out and back in.
set -euo pipefail

echo "==> Installing Docker, Docker Compose and Git (from Ubuntu's own packages)"
sudo apt-get update -y
sudo apt-get install -y docker.io docker-compose-v2 git
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"   # use docker without sudo (after logging in again)

echo "==> Adding 2 GB of swap (helps a small server build the app)"
if ! sudo swapon --show | grep -q /swapfile; then
    sudo fallocate -l 2G /swapfile
    sudo chmod 600 /swapfile
    sudo mkswap /swapfile
    sudo swapon /swapfile
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

echo
echo "Done. Now LOG OUT and LOG IN again (so 'docker' works without sudo), then continue with DEPLOY.md step 6."
