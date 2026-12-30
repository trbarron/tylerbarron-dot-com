@app
tb-website-remix

@aws
prune true
runtime nodejs24.x
memory 2048
region us-west-2
timeout 30
architecture x86_64

@http
/*
  method any
  src server

# Copies Redis to a private bucket at 3:15 in the morning (docs/deployment.md, Redis backups).
@scheduled
redis-backup
  cron 15 3 * * ? *
  timezone America/Denver
  src build/redis-backup

# CloudFront serves /assets, /fonts and /images from the CDN bucket, which the
# deploy workflow syncs. This folder does not exist, so arc deploy skips
# uploading to Architect's own static bucket, which nothing reads. Keep the
# section: removing @static makes CloudFormation try to delete that (non-empty)
# bucket.
@static
folder arc-static-unused

@env
production
  NODE_ENV
  REDIS_TLS_URL
  GA_TRACKING_ID G-S3MFTCJ7ZW
  CAMEL_NOTIFY_TOPIC_ARN
  POKEMON_CUP_EMAIL
  ORIGIN_VERIFY

@plugins
practice-log
  src infra/practice-log.mjs
redis-backup
  src infra/redis-backup/plugin.mjs
