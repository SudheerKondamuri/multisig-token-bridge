"use client";

import { useState, useEffect, useCallback } from "react";
import { ethers } from "ethers";
import {
  BRIDGE_ABI,
  ERC20_ABI,
  CHAINS,
  RELAYER_API_URL,
  BridgeConfig,
  fetchBridgeConfig,
} from "@/config";

interface Transaction {
  sourceTxHash: string;
  destinationTxHash: string | null;
  sender: string;
  recipient: string;
  amount: string;
  status: string;
  timestamp: string;
}

declare global {
  interface Window {
    ethereum?: any;
  }
}

export default function BridgePage() {
  // ── Wallet State ──
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);

  // ── Bridge Config (fetched from relayer) ──
  const [bridgeConfig, setBridgeConfig] = useState<BridgeConfig | null>(null);

  // ── Bridge State ──
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState<"lock" | "burn">("lock");
  const [txStatus, setTxStatus] = useState<string>("");
  const [statusType, setStatusType] = useState<"locked" | "complete" | "error" | "pending" | "">("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── History ──
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // ═══════════════════════════════════════════
  // Fetch bridge config from relayer on mount
  // ═══════════════════════════════════════════
  useEffect(() => {
    fetchBridgeConfig().then(setBridgeConfig);
  }, []);

  // ═══════════════════════════════════════════
  // Wallet Connection
  // ═══════════════════════════════════════════
  const connectWallet = useCallback(async () => {
    if (typeof window === "undefined" || !window.ethereum) {
      alert("Please install MetaMask to use this dApp");
      return;
    }
    try {
      const browserProvider = new ethers.BrowserProvider(window.ethereum);
      const accounts = await browserProvider.send("eth_requestAccounts", []);
      const network = await browserProvider.getNetwork();
      setProvider(browserProvider);
      setAccount(accounts[0]);
      setChainId(Number(network.chainId));
    } catch (err: any) {
      console.error("Failed to connect wallet:", err);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.ethereum) return;
    const handleAccountsChanged = (accounts: string[]) => {
      if (accounts.length === 0) { setAccount(null); setProvider(null); }
      else setAccount(accounts[0]);
    };
    const handleChainChanged = (chainIdHex: string) => {
      setChainId(parseInt(chainIdHex, 16));
      setProvider(new ethers.BrowserProvider(window.ethereum));
    };
    window.ethereum.on("accountsChanged", handleAccountsChanged);
    window.ethereum.on("chainChanged", handleChainChanged);
    return () => {
      window.ethereum?.removeListener("accountsChanged", handleAccountsChanged);
      window.ethereum?.removeListener("chainChanged", handleChainChanged);
    };
  }, []);

  // ═══════════════════════════════════════════
  // Fetch transaction history
  // ═══════════════════════════════════════════
  const fetchTransactions = useCallback(async () => {
    if (!account) return;
    setLoadingHistory(true);
    try {
      const res = await fetch(`${RELAYER_API_URL}/transactions/${account}`);
      if (res.ok) {
        const data = await res.json();
        setTransactions(data.transactions || []);
      }
    } catch (err) {
      console.error("Failed to fetch transactions:", err);
    } finally {
      setLoadingHistory(false);
    }
  }, [account]);

  useEffect(() => {
    if (account) fetchTransactions();
  }, [account, fetchTransactions]);

  // ═══════════════════════════════════════════
  // Poll for transaction status
  // ═══════════════════════════════════════════
  const pollTransactionStatus = useCallback(
    async (txHash: string): Promise<void> => {
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        try {
          const res = await fetch(`${RELAYER_API_URL}/transaction/${txHash}`);
          if (res.ok) {
            const data = await res.json();
            if (data.status === "MINTED" || data.status === "COMPLETED") {
              setTxStatus("Bridge complete!");
              setStatusType("complete");
              fetchTransactions();
              return;
            }
            if (data.status === "FAILED") {
              setTxStatus("Bridge failed. Please try again.");
              setStatusType("error");
              return;
            }
          }
        } catch {}
      }
      setTxStatus("Status unknown — check history later.");
      setStatusType("pending");
    },
    [fetchTransactions]
  );

  // ═══════════════════════════════════════════
  // Bridge Submit
  // ═══════════════════════════════════════════
  const handleBridgeSubmit = async () => {
    if (!provider || !account || !amount || !bridgeConfig) return;
    const parsedAmount = ethers.parseEther(amount);
    if (parsedAmount <= 0n) { setTxStatus("Enter a valid amount"); setStatusType("error"); return; }

    setIsSubmitting(true);
    setTxStatus("");
    setStatusType("");

    try {
      const signer = await provider.getSigner();
      const src = bridgeConfig.sourceChain;
      const dst = bridgeConfig.destinationChain;

      if (direction === "lock") {
        const tokenContract = new ethers.Contract(src.tokenContractAddress, ERC20_ABI, signer);
        const bridgeContract = new ethers.Contract(src.bridgeContractAddress, BRIDGE_ABI, signer);

        setTxStatus("Approving token transfer..."); setStatusType("pending");
        const approveTx = await tokenContract.approve(src.bridgeContractAddress, parsedAmount);
        await approveTx.wait();

        setTxStatus("Locking tokens on source chain...");
        const lockTx = await bridgeContract.lock(src.tokenContractAddress, parsedAmount, account);
        const receipt = await lockTx.wait();

        setTxStatus("Locking complete, awaiting validation..."); setStatusType("locked");
        await pollTransactionStatus(receipt.hash);
      } else {
        const wrappedContract = new ethers.Contract(dst.wrappedTokenContractAddress, ERC20_ABI, signer);
        const bridgeContract = new ethers.Contract(dst.bridgeContractAddress, BRIDGE_ABI, signer);

        setTxStatus("Approving wrapped token burn..."); setStatusType("pending");
        const approveTx = await wrappedContract.approve(dst.bridgeContractAddress, parsedAmount);
        await approveTx.wait();

        setTxStatus("Burning wrapped tokens...");
        const burnTx = await bridgeContract.burn(dst.wrappedTokenContractAddress, parsedAmount, account);
        const receipt = await burnTx.wait();

        setTxStatus("Burn complete, awaiting unlock..."); setStatusType("locked");
        await pollTransactionStatus(receipt.hash);
      }
    } catch (err: any) {
      console.error("Bridge error:", err);
      setTxStatus(err?.reason || err?.message || "Transaction failed");
      setStatusType("error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ═══════════════════════════════════════════
  // Helpers
  // ═══════════════════════════════════════════
  const getNetworkName = (): string => {
    if (!chainId) return "Not connected";
    return CHAINS[chainId]?.name || `Chain ${chainId}`;
  };
  const truncateAddress = (addr: string) => `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  const formatAmount = (wei: string) => {
    try { return parseFloat(ethers.formatEther(wei)).toFixed(4); } catch { return wei; }
  };
  const swapDirection = () => setDirection((d) => (d === "lock" ? "burn" : "lock"));

  const srcChainId = bridgeConfig?.sourceChain.chainId || 31337;
  const dstChainId = bridgeConfig?.destinationChain.chainId || 31337;
  const sourceChain = CHAINS[srcChainId] || { name: "Source Chain", shortName: "Source", icon: "?" };
  const destChain = CHAINS[dstChainId] || { name: "Dest Chain", shortName: "Dest", icon: "?" };
  const fromChain = direction === "lock" ? sourceChain : destChain;
  const toChain = direction === "lock" ? destChain : sourceChain;

  // ═══════════════════════════════════════════
  // Render
  // ═══════════════════════════════════════════
  return (
    <div className="app-container">
      <nav className="navbar">
        <div className="navbar-brand">
          <div className="navbar-logo">CB</div>
          <div>
            <div className="navbar-title">CrossBridge</div>
            <div className="navbar-subtitle">Cross-Chain Token Bridge</div>
          </div>
        </div>
        <div className="navbar-right">
          {account && chainId && (
            <>
              <div className="network-badge" data-testid="network-name">
                <span className="network-dot" />
                {getNetworkName()}
              </div>
              <div className="wallet-address" data-testid="user-address">
                {truncateAddress(account)}
              </div>
            </>
          )}
          {!account ? (
            <button className="btn btn-connect" data-testid="connect-wallet-btn" onClick={connectWallet}>
              🔗 Connect Wallet
            </button>
          ) : (
            <button className="btn btn-outline" onClick={() => { setAccount(null); setProvider(null); }}>
              Disconnect
            </button>
          )}
        </div>
      </nav>

      <div className="hero">
        <h1>Bridge Tokens Across Chains</h1>
        <p>Securely transfer ERC-20 tokens between EVM testnets with multi-signature validator consensus.</p>
      </div>

      <div className="bridge-section">
        <div className="bridge-card">
          <div className="bridge-card-header">
            <span className="bridge-card-title">
              {direction === "lock" ? "🔒 Lock & Mint" : "🔥 Burn & Unlock"}
            </span>
            <span className="bridge-card-badge">
              {direction === "lock" ? "Source → Dest" : "Dest → Source"}
            </span>
          </div>

          <div className="chain-flow">
            <div className="chain-box">
              <div className="chain-box-label">From</div>
              <div className="chain-box-name">
                <span className={`chain-icon ${direction === "lock" ? "chain-icon-eth" : "chain-icon-poly"}`}>
                  {fromChain.icon}
                </span>
                {fromChain.name}
              </div>
            </div>
            <button className="swap-btn" onClick={swapDirection} title="Swap direction">⇅</button>
            <div className="chain-box">
              <div className="chain-box-label">To</div>
              <div className="chain-box-name">
                <span className={`chain-icon ${direction === "lock" ? "chain-icon-poly" : "chain-icon-eth"}`}>
                  {toChain.icon}
                </span>
                {toChain.name}
              </div>
            </div>
          </div>

          <div className="amount-container">
            <div className="amount-label">Amount</div>
            <div className="amount-input-wrapper">
              <input
                type="number" className="amount-input" data-testid="amount-input"
                placeholder="0.0" value={amount} onChange={(e) => setAmount(e.target.value)}
                min="0" step="any" disabled={isSubmitting}
              />
              <span className="amount-token-badge">{direction === "lock" ? "BTT" : "wBTT"}</span>
            </div>
          </div>

          <button
            className="btn btn-primary btn-full" data-testid="bridge-submit-btn"
            onClick={handleBridgeSubmit} disabled={!account || !amount || isSubmitting || !bridgeConfig}
          >
            {isSubmitting ? (<><span className="spinner" /> Processing...</>) :
              !account ? "Connect Wallet First" :
              direction === "lock" ? "Lock & Bridge Tokens" : "Burn & Unlock Tokens"}
          </button>

          {txStatus && (
            <div className={`status-container status-${statusType}`} data-testid="transaction-status">
              {(statusType === "pending" || statusType === "locked") && <span className="spinner" />}
              {statusType === "complete" && "✓"}
              {statusType === "error" && "✕"}
              {txStatus}
            </div>
          )}
        </div>

        {account && (
          <div className="history-card">
            <div className="history-title">
              📋 Transaction History
              <button className="btn btn-outline" onClick={fetchTransactions}
                style={{ marginLeft: "auto", padding: "6px 12px", fontSize: "12px" }}
                disabled={loadingHistory}>
                {loadingHistory ? "Loading..." : "Refresh"}
              </button>
            </div>
            <div className="history-list">
              {transactions.length === 0 ? (
                <div className="history-empty">No transactions yet. Start bridging!</div>
              ) : (
                transactions.map((tx, i) => (
                  <div className="history-item" key={tx.sourceTxHash || i}>
                    <div className="history-item-left">
                      <span className="history-item-amount">{formatAmount(tx.amount)} tokens</span>
                      <span className="history-item-hash">{truncateAddress(tx.sourceTxHash)}</span>
                    </div>
                    <span className={`history-item-status ${tx.status.toLowerCase()}`}>{tx.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      <footer className="footer">CrossBridge — Multi-Signature Cross-Chain Token Bridge © 2026</footer>
    </div>
  );
}
