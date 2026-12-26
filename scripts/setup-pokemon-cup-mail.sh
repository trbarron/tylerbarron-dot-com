#!/usr/bin/env bash
# One-time AWS setup for Pokémon Cup entry alerts. Run it from an admin session
# before the deploy that adds the form:
#
#   ./scripts/setup-pokemon-cup-mail.sh you@example.com --profile admin
#
# The address must already be verified in SES (us-west-2). It is stored only in
# AWS. This lets the site's Lambda send email from that address to itself, and
# nothing else, then sends one test message.
set -euo pipefail

EMAIL="${1:?usage: $0 <verified address> [aws options]}"
shift
REGION=us-west-2
APP=tb-website-remix
STACK=TbWebsiteRemixProduction
aws_() { aws "${AWS_OPTIONS[@]}" --region "$REGION" "$@"; }
AWS_OPTIONS=("$@")

VERIFIED=$(aws_ sesv2 get-email-identity --email-identity "$EMAIL" --query VerifiedForSendingStatus --output text)
[ "$VERIFIED" = True ] || { echo "$EMAIL is not verified in SES ($REGION)." >&2; exit 1; }

ACCOUNT=$(aws_ sts get-caller-identity --query Account --output text)
ROLE=$(aws_ cloudformation describe-stack-resources --stack-name "$STACK" \
  --query "StackResources[?LogicalResourceId=='Role'].PhysicalResourceId | [0]" --output text)
[ -n "$ROLE" ] && [ "$ROLE" != None ] || { echo "Could not find the site's role in $STACK." >&2; exit 1; }

POLICY=$(cat <<JSON
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "ses:SendEmail",
    "Resource": "arn:aws:ses:$REGION:$ACCOUNT:identity/$EMAIL",
    "Condition": { "ForAllValues:StringEquals": { "ses:Recipients": ["$EMAIL"] } }
  }]
}
JSON
)
aws_ iam put-role-policy --role-name "$ROLE" --policy-name pokemon-cup-mail --policy-document "$POLICY"
echo "Policy pokemon-cup-mail set on $ROLE"

aws_ ssm put-parameter --name "/$APP/production/POKEMON_CUP_EMAIL" --type SecureString --value "$EMAIL" --overwrite >/dev/null
echo "POKEMON_CUP_EMAIL stored. The next deploy gives it to the site."

aws_ sesv2 send-email --from-email-address "$EMAIL" --destination "ToAddresses=$EMAIL" \
  --content 'Simple={Subject={Data="Pokemon Cup: test alert"},Body={Text={Data="Entry alerts can reach this address."}}}' >/dev/null
echo "Test message sent. Check that it arrives, and is not in spam."
