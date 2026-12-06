module.exports = {
  apps: [{
    name: "depo-kereta-discord-bot",
    script: "src/index.js",
    instances: 1,
    exec_mode: "fork",
    autorestart: true,
    watch: false,
    max_memory_restart: "300M",
    time: true,
    env: { NODE_ENV: "production" }
  }]
};
