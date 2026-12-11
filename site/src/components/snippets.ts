// Install commands, with {{V}} for the latest release (ReleaseCode
// fills it in). Kept here rather than in the .mdx pages because MDX
// strips the indentation of continuation lines inside an expression.

export const kubectlF = `pipx install \\
  "git+https://github.com/einheitdev/f@v{{V}}#subdirectory=kubectl-f"
kubectl f install --platform kind      # or gke, eks`;

export const kubectlFFull = `pipx install \\
  "git+https://github.com/einheitdev/f@v{{V}}#subdirectory=kubectl-f"
kubectl f --version
kubectl f install --platform kind      # or gke, eks
kubectl f connectivity test`;

export const helm = `helm install f oci://ghcr.io/einheitdev/charts/f \\
  --version {{V}} --namespace kube-system`;

export const helmNoKubeProxy = `API=$(kubectl get endpointslices -n default \\
  -l kubernetes.io/service-name=kubernetes \\
  -o jsonpath='{.items[0].endpoints[0].addresses[0]}')
helm install f oci://ghcr.io/einheitdev/charts/f --version {{V}} \\
  --namespace kube-system --set-string config.api-host=$API \\
  --set-string config.api-port=6443 --set-string config.nodeports=1`;

// einheit's APT repository at einheit.dev/repo, as f's README and
// docs/install.md write it (ReleaseCode trims the leading newline).
export const apt = `
sudo curl -fsSLo /usr/share/keyrings/einheit-archive-keyring.asc \\
  https://einheit.dev/repo/key.gpg
sudo tee /etc/apt/sources.list.d/einheit-f.sources <<'EOF'
Types: deb
URIs: https://einheit.dev/repo
Suites: stable
Components: main
Signed-By: /usr/share/keyrings/einheit-archive-keyring.asc
EOF
sudo apt update && sudo apt install f-firewall`;

// The release's packages, checked: docs/install.md's host path.
export const debChecked = `gh release download v{{V}} --repo einheitdev/f \\
  --pattern '*.deb' --pattern SHA256SUMS
sha256sum -c --ignore-missing SHA256SUMS
sudo apt install ./f-*_{{V}}-1_amd64.deb`;
