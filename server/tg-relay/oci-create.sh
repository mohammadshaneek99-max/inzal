#!/usr/bin/env bash
# Creates the Inzal video relay VM on Oracle Cloud (Always Free shapes only). Run in OCI Cloud Shell:
#   curl -fs https://raw.githubusercontent.com/mohammadshaneek99-max/inzal/main/server/tg-relay/oci-create.sh -o c.sh && nohup bash c.sh > c.log 2>&1 &
#   tail -f c.log
# The VM key is generated here and only its SHA-256 is printed; that hash goes into
# private.telegram_settings (relay_key_hash) so the relay-config edge function accepts the VM.
# Network: its own VCN with a public subnet, ports 22/80/443 open. Shape: Ampere A1 (2 OCPU, 12 GB)
# in any availability domain with capacity, else the AMD micro shape. Both are Always Free.
set -u
# Kept in the Cloud Shell home so a re-run reuses the same key (and the same hash).
KEYFILE="$HOME/.inzal_relay_key"
[ -s "$KEYFILE" ] || (umask 077; openssl rand -hex 24 > "$KEYFILE")
RELAY_KEY="${RELAY_KEY:-$(cat "$KEYFILE")}"
echo "RELAY_KEY_HASH=$(printf %s "$RELAY_KEY" | sha256sum | cut -d' ' -f1)"
C="$OCI_TENANCY"
ANON="sb_publishable_D8YlwUy-XWtPvoXAp7K00A_E5yYL5ZL"
q() { "$@" --raw-output 2>/dev/null; }

VCN=$(q oci network vcn list -c "$C" --display-name inzal-vcn --query 'data[0].id')
if [ -z "$VCN" ] || [ "$VCN" = "null" ]; then
  VCN=$(q oci network vcn create -c "$C" --cidr-block 10.0.0.0/16 --display-name inzal-vcn --dns-label inzalvcn --wait-for-state AVAILABLE --query data.id)
  IGW=$(q oci network internet-gateway create -c "$C" --vcn-id "$VCN" --is-enabled true --display-name inzal-igw --wait-for-state AVAILABLE --query data.id)
  RT=$(q oci network vcn get --vcn-id "$VCN" --query 'data."default-route-table-id"')
  oci network route-table update --rt-id "$RT" --force --route-rules "[{\"destination\":\"0.0.0.0/0\",\"networkEntityId\":\"$IGW\"}]" >/dev/null
  SL=$(q oci network vcn get --vcn-id "$VCN" --query 'data."default-security-list-id"')
  oci network security-list update --security-list-id "$SL" --force --ingress-security-rules \
    '[{"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":22,"max":22}}},{"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":80,"max":80}}},{"protocol":"6","source":"0.0.0.0/0","tcpOptions":{"destinationPortRange":{"min":443,"max":443}}}]' >/dev/null
  SUB=$(q oci network subnet create -c "$C" --vcn-id "$VCN" --cidr-block 10.0.0.0/24 --display-name inzal-subnet --dns-label inzalsub --wait-for-state AVAILABLE --query data.id)
else
  SUB=$(q oci network subnet list -c "$C" --vcn-id "$VCN" --query 'data[0].id')
fi
echo "network ready"

# REPLACE=1 terminates the current relay VM first (a new one picks up the latest cloud-init).
if [ "${REPLACE:-${replace:-0}}" = 1 ]; then
  for OLD in $(oci compute instance list -c "$C" --display-name inzal-relay --lifecycle-state RUNNING --query 'data[].id' --raw-output 2>/dev/null | tr -d '[]", '); do
    echo "terminating $OLD"; oci compute instance terminate --instance-id "$OLD" --force --wait-for-state TERMINATED >/dev/null
  done
fi

curl -fsSL https://raw.githubusercontent.com/mohammadshaneek99-max/inzal/main/server/tg-relay/cloud-init.yaml.template \
  | sed -e "s|__ANON_KEY__|$ANON|" -e "s|__RELAY_KEY__|$RELAY_KEY|" > /tmp/ci.yaml

# Always Free capacity in Frankfurt comes and goes: keep trying every AD for up to ~25 minutes.
ID=""
for ROUND in $(seq 1 25); do
  for SHAPE in VM.Standard.A1.Flex VM.Standard.E2.1.Micro; do
    CFG=(); [ "$SHAPE" = VM.Standard.A1.Flex ] && CFG=(--shape-config '{"ocpus":2,"memoryInGBs":12}')
    IMG=$(q oci compute image list -c "$C" --operating-system "Canonical Ubuntu" --operating-system-version "22.04" --shape "$SHAPE" --sort-by TIMECREATED --query 'data[0].id')
    for AD in $(oci iam availability-domain list -c "$C" --query 'data[].name' --raw-output | tr -d '[]", '); do
      echo "round $ROUND: $SHAPE in $AD"
      ID=$(oci compute instance launch -c "$C" --availability-domain "$AD" --shape "$SHAPE" "${CFG[@]}" --image-id "$IMG" \
        --subnet-id "$SUB" --assign-public-ip true --display-name inzal-relay --user-data-file /tmp/ci.yaml \
        --wait-for-state RUNNING --query data.id --raw-output 2>$HOME/relay-err.txt) && [ -n "$ID" ] && break 3
      ID=""; grep -m1 -i '"message"' $HOME/relay-err.txt || tail -c 300 $HOME/relay-err.txt
    done
  done
  sleep 45
done
rm -f /tmp/ci.yaml
[ -z "$ID" ] && { echo "NO CAPACITY: try again later"; exit 1; }
sleep 15
echo "CREATED $SHAPE  public IP: $(q oci compute instance list-vnics --instance-id "$ID" --query 'data[0]."public-ip"')"
