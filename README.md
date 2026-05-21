# Cross-Chain ERC-20 Token Bridge

A fully functional cross-chain asset bridge for transferring ERC-20 tokens between two EVM-compatible testnets (Ethereum Sepolia ↔ Polygon Amoy), featuring multi-signature validator consensus.

![Architecture](https://img.shields.io/badge/Architecture-Lock%20%26%20Mint-blue)
![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636)
![Node.js](https://img.shields.io/badge/Node.js-18+-339933)
![Next.js](https://img.shields.io/badge/Next.js-14-000000)

## Architecture

```
┌──────────────────┐                    ┌──────────────────┐
│   Source Chain    │                    │   Dest Chain     │
│   (Sepolia)      │                    │   (Amoy)         │
│                  │                    │                  │
│  ┌────────────┐  │    ┌──────────┐    │  ┌────────────┐  │
│  │  Bridge.sol │◄─┼────┤ Relayer  ├────┼─►│ Bridge.sol  │  │
│  │  (lock/    │  │    │ Service  │    │  │ (mint/burn)│  │
│  │   unlock)  │  │    │          │    │  │            │  │
│  └────────────┘  │    │ ┌──────┐ │    │  └────────────┘  │
│                  │    │ │ PG DB│ │    │                  │
│  ┌────────────┐  │    │ └──────┘ │    │  ┌────────────┐  │
│  │ TestToken  │  │    └──────────┘    │  │WrappedToken│  │
│  │  (ERC-20)  │  │                    │  │  (ERC-20)  │  │
│  └────────────┘  │                    │  └────────────┘  │
└──────────────────┘                    └──────────────────┘
```

## Project Structure

```
multisig-token-bridge/
├── contracts/               # Solidity smart contracts (Hardhat)
│   ├── contracts/
│   │   ├── Bridge.sol       # Core bridge contract (lock/unlock/mint/burn)
│   │   ├── WrappedToken.sol # Wrapped ERC-20 token for destination chain
│   │   └── TestToken.sol    # Test ERC-20 token
│   ├── scripts/             # Deployment scripts
│   ├── test/                # Hardhat test suite
│   └── hardhat.config.ts
├── relayer/                 # Off-chain relayer service (Node.js)
│   ├── src/
│   │   ├── index.ts         # Entry point
│   │   ├── api.ts           # REST API endpoints
│   │   ├── db.ts            # PostgreSQL database layer
│   │   ├── listeners.ts     # Blockchain event listeners
│   │   ├── signer.ts        # Multi-sig validator logic
│   │   └── abi.ts           # Contract ABI definitions
│   └── Dockerfile
├── frontend/                # Next.js dApp
│   └── src/
│       ├── app/
│       │   ├── layout.tsx   # Root layout
│       │   ├── page.tsx     # Bridge interface
│       │   └── globals.css  # Design system
│       └── config.ts        # Chain & contract configuration
├── docker-compose.yml       # PostgreSQL + Relayer orchestration
├── .env.example             # Environment variables template
├── submission.json          # Deployed contract addresses
└── README.md
```

## Quick Start

### Prerequisites
- Node.js ≥ 18
- Docker & Docker Compose
- MetaMask browser extension
- Test ETH (Sepolia) & MATIC (Amoy) from faucets

### 1. Clone & Install

```bash
git clone <repo-url>
cd multisig-token-bridge

# Install all workspace dependencies
yarn install
```

### 2. Environment Setup

```bash
cp .env.example .env
# Edit .env with your RPC URLs, deployer key, and validator keys
```

### 3. Compile & Test Contracts

```bash
yarn workspace contracts compile
yarn workspace contracts test
```

### 4. Deploy Contracts

```bash
# Deploy to source chain (Sepolia)
yarn workspace contracts deploy:source

# Deploy to destination chain (Amoy)
yarn workspace contracts deploy:destination
```

After deployment, update `submission.json` and `.env` with the deployed contract addresses.

### 5. Start the Relayer

```bash
# Using Docker Compose (recommended)
docker-compose up -d --build

# Verify services are healthy
docker-compose ps
```

### 6. Start the Frontend

```bash
yarn workspace frontend dev
# Opens at http://localhost:3000
```

## Smart Contracts

### Bridge.sol
The core bridge contract deployed on both chains:
- **Source chain**: `lock()` to lock ERC-20 tokens, `unlock()` to release them
- **Destination chain**: `mint()` to mint wrapped tokens, `burn()` to burn them
- **Security**: Multi-sig validation, nonce replay protection, pausable
- **Admin**: Validator management (add/remove), pause/unpause

### WrappedToken.sol
An ERC-20 token with `AccessControl` where only the Bridge contract holds the `MINTER_ROLE`.

### TestToken.sol
A simple ERC-20 token for testing purposes.

## Relayer Service

The relayer listens for bridge events on both chains and processes cross-chain transfers:

1. Detects `TokensLocked` events → generates validator signatures → submits `mint()` on destination
2. Detects `TokensBurned` events → generates validator signatures → submits `unlock()` on source

### API Endpoints

| Endpoint | Method | Description |
|---|---|---|
| `/health` | GET | Health check |
| `/transactions/:address` | GET | Transaction history for a user |
| `/transaction/:txHash` | GET | Single transaction by source tx hash |

## Security Features

- **Multi-Signature Validation**: 3-of-5 validator quorum required for cross-chain operations
- **Nonce Replay Protection**: Each bridge transaction uses a unique nonce, preventing replay attacks
- **Pausable**: Bridge can be paused in emergencies by the admin
- **AccessControl**: Wrapped token minting restricted to the bridge contract
- **SafeERC20**: Safe token transfers using OpenZeppelin's SafeERC20

## Environment Variables

See `.env.example` for the complete list of required environment variables.

## License

MIT
