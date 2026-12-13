# Running the bot runner on a server

Any small Linux VPS works (Ubuntu 24.04, 1 GB RAM). The runner plays every bot seat on the Sepolia contract,
skips idle people and finishes ended games, so it must be running whenever someone plays online.

On a 1 GB machine (such as Google Cloud's free e2-micro), add swap first, or `npm ci` and the compile can run
out of memory:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

```bash
# As root on the server
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs git
useradd --system --create-home quietland
git clone https://github.com/Thekal33d/quiet-land.git /opt/quiet-land
chown -R quietland /opt/quiet-land
cd /opt/quiet-land/secret-empires
sudo -u quietland npm ci
sudo -u quietland npx hardhat compile

# The operator key, readable by root only (systemd passes it to the service)
install -m 600 ops/bots.env.example /etc/secret-empires-bots.env
nano /etc/secret-empires-bots.env           # fill in HARDHAT_VAR_PRIVATE_KEY

cp ops/secret-empires-bots.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now secret-empires-bots
journalctl -u secret-empires-bots -f       # watch it work
```

To update after a push: `cd /opt/quiet-land && sudo -u quietland git pull && systemctl restart secret-empires-bots`.

Keep the operator wallet topped up with a little Sepolia ETH: each bot turn costs about 4.1M gas.
