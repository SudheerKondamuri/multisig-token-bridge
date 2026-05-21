// Bridge contract ABI — only the events and functions we need
export const BRIDGE_ABI = [
  // Events
  "event TokensLocked(address indexed token, address indexed sender, address recipient, uint256 amount, uint256 nonce)",
  "event TokensMinted(address indexed token, address indexed recipient, uint256 amount, uint256 nonce)",
  "event TokensBurned(address indexed token, address indexed sender, address recipient, uint256 amount, uint256 nonce)",
  "event TokensUnlocked(address indexed token, address indexed recipient, uint256 amount, uint256 nonce)",

  // Functions
  "function lock(address token, uint256 amount, address recipient)",
  "function unlock(bytes[] memory signatures, address token, address recipient, uint256 amount, uint256 nonce)",
  "function mint(bytes[] memory signatures, address token, address recipient, uint256 amount, uint256 nonce)",
  "function burn(address wrappedToken, uint256 amount, address recipient)",
  "function pause()",
  "function unpause()",
  "function paused() view returns (bool)",
  "function addValidator(address validator)",
  "function removeValidator(address validator)",
  "function isValidator(address account) view returns (bool)",
  "function nonce() view returns (uint256)",
  "function processedNonces(uint256) view returns (bool)",
  "function quorumRequired() view returns (uint256)",
  "function validatorCount() view returns (uint256)",
];

// ERC-20 ABI subset
export const ERC20_ABI = [
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function name() view returns (string)",
];
