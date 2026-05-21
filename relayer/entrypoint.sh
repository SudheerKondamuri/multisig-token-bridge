#!/bin/sh
set -e

echo "[ENTRYPOINT] Waiting for contract deployment..."
while [ ! -f /shared/addresses.json ]; do
  sleep 2
  echo "[ENTRYPOINT] Still waiting for /shared/addresses.json..."
done

echo "[ENTRYPOINT] Deploy output found! Reading addresses..."

# Parse addresses using node
eval $(node -e "
  const cfg = JSON.parse(require('fs').readFileSync('/shared/addresses.json', 'utf8'));
  console.log('export SOURCE_BRIDGE_ADDRESS=' + cfg.sourceBridgeAddress);
  console.log('export DESTINATION_BRIDGE_ADDRESS=' + cfg.destBridgeAddress);
  console.log('export SOURCE_TOKEN_ADDRESS=' + cfg.testTokenAddress);
  console.log('export WRAPPED_TOKEN_ADDRESS=' + cfg.wrappedTokenAddress);
  if (cfg.validatorKeys) console.log('export VALIDATOR_PRIVATE_KEYS=' + cfg.validatorKeys);
")

echo "[ENTRYPOINT] Source Bridge:  $SOURCE_BRIDGE_ADDRESS"
echo "[ENTRYPOINT] Dest Bridge:    $DESTINATION_BRIDGE_ADDRESS"
echo "[ENTRYPOINT] Source Token:   $SOURCE_TOKEN_ADDRESS"
echo "[ENTRYPOINT] Wrapped Token:  $WRAPPED_TOKEN_ADDRESS"
echo "[ENTRYPOINT] Starting relayer service..."

exec node dist/index.js
