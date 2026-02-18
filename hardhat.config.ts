import { HardhatUserConfig } from "hardhat/config";
import "@openzeppelin/hardhat-upgrades";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";
import "./scripts";
import { vars } from "hardhat/config";

const ETHERSCAN_API_KEY = vars.get("ETHERSCAN_API_KEY");

// === Set up a global proxy (to solve the timeout of block browser API access) ===
import { ProxyAgent, setGlobalDispatcher } from "undici";
import { EventFragment } from "ethers";
const proxyAgent = new ProxyAgent("http://127.0.0.1:7890");
setGlobalDispatcher(proxyAgent);

dotenv.config();

const deployer = process.env.DEPLOY_PRIVATE_KEY || "0x" + "11".repeat(32);

const config: HardhatUserConfig = {
  solidity: {
    compilers: [
      {
        version: "0.8.26",
        settings: {
          optimizer: {
            enabled: true,
            runs: 200,
            details: {
              yul: true,
            },
          },
          evmVersion: "cancun",
        },
      },
    ],
  },
  networks: {
    hardhat: {
      allowUnlimitedContractSize: true,
      gas: 29000000,
    },
    local: {
      chainId: 31337,
      url: "http://127.0.0.1:8545",
      accounts: [deployer],
    },
    eth: {
      chainId: 1,
      url: process.env.ETH_MAINNET_RPC_URL || "https://mainnet.infura.io/v3/2a107d73588a4bc38071a093c218bccd",
      accounts: [deployer],
    },
    bsc: {
      chainId: 56,
      url: process.env.BSC_MAINNET_RPC_URL || "https://binance.llamarpc.com",
      accounts: [deployer],
    },
    linea_mainnet: {
      chainId: 59144,
      url: process.env.LINEA_RPC_URL || "https://rpc.linea.build",
      accounts: [deployer],
    },
    polygon: {
      chainId: 137,
      url : process.env.POLYGON_MAINNET_RPC_URL || "",
      accounts: [deployer],
    },
    polygontest: {
      chainId: 80002,
      url :  process.env.POLYGON_AMOY_RPC_URL || "",
      accounts: [deployer],
    },
    baseMain: {
      chainId: 8453,
      url: process.env.BASE_MAIN_RPC_URL || "https://base.llamarpc.com",
      accounts: [deployer],
    },
    scrollMain: {
      chainId: 534352,
      url: process.env.SCROLL_MAIN_RPC_URL || "https://rpc.scroll.io",
      accounts: [deployer],
    },
    scrollTest: {
      chainId: 534351,
      url:
        process.env.SCROLL_SEPOLIA_RPC_URL ||
        "https://rpc.ankr.com/scroll_sepolia_testnet",
      accounts: [deployer],
    },
    duckMain: {
      chainId: 5545,
      url: process.env.DUCK_MAIN_RPC_URL || "https://rpc-hk.duckchain.io",
      accounts: [deployer],
    },
    mainnet: {
      chainId: 1,
      url: process.env.ETH_MAINNET_RPC_URL || "https://eth.llamarpc.com",
      accounts: [deployer],
    },
    sepolia: {
      chainId: 11155111,
      url:
        process.env.SEPOLIA_RPC_URL || "https://sepolia.infura.io/v3/2a107d73588a4bc38071a093c218bccd",
      accounts: [deployer],
    },
    bscTestnet: {
      chainId: 97,
      url:
        process.env.BSC_TESETNET_RPC_URL ||
        "https://bsc-testnet-rpc.publicnode.com",
      accounts: [deployer],
    },
    dogechain: {
      chainId: 2000,
      url: process.env.DOGECHAIN_RPC_URL || "https://rpc.dogechain.dog",
      accounts: [deployer],
    },
    arbitrum: {
      chainId: 42161,
      url:
        process.env.ARBITRUM_RPC_URL ||
        "https://arbitrum-one-rpc.publicnode.com",
      accounts: [deployer],
    },
    opMain: {
      chainId: 10,
      url: process.env.OP_RPC_URL || "https://optimism.llamarpc.com",
      accounts: [deployer],
    },
    duckchainTest: {
      chainId: 202105,
      url: process.env.DUCKCHAIN_TESTNET_RPC_URL || "https://testnet-rpc.duckchain.io",
      accounts: [deployer],
    },
  },
  etherscan: {
    apiKey: {
      baseSepolia: process.env.BASE_BLOCK_EXPLORER_KEY || "",
      baseMainnet: process.env.BASE_BLOCK_EXPLORER_KEY || "",
      linea_mainnet: process.env.LINEA_BLOCK_EXPLORER_KEY || "",
      linea_tesetnet: process.env.LINEA_BLOCK_EXPLORER_KEY || "",
      bscTestnet: process.env.BNB_BLOCK_EXPLORER_KEY || "",
      bsc: process.env.BNB_BLOCK_EXPLORER_KEY || "",
      polygon: process.env.POLYGON_BLOCK_EXPLORER_KEY || "",
      polygontest: process.env.POLYGON_BLOCK_EXPLORER_KEY || "",
      mainnet: process.env.ETHEREUM_BLOCK_EXPLORER_KEY || "",
      eth: process.env.ETHEREUM_BLOCK_EXPLORER_KEY || "",
      sepolia: process.env.ETHEREUM_BLOCK_EXPLORER_KEY || "",
      arb: process.env.ARB_BLOCK_EXPLORER_KEY || "",
      duckchainTest: "xxx",
    },
    customChains: [
      {
        network: "eth",
        urls: {
          apiURL: "https://api.etherscan.io/v2/api?chainid=1",
          browserURL: "https://etherscan.com",
        },
        chainId: 1,
      },
      {
        network: "bsc",
        chainId: 56,
        urls: {
          apiURL: "https://api.etherscan.io/v2/api?chainid=56",
          browserURL: "https://bscscan.com",
        },
      },
      {
        network: "bscTestnet",
        urls: {
          apiURL: "https://api.etherscan.io/v2/api?chainid=97",
          browserURL: "https://testnet.bscscan.com",
        },
        chainId: 97,
      },
      {
        network: "sepolia",
        urls: {
          apiURL: "https://api.etherscan.io/v2/api?chainid=11155111",
          browserURL: "https://sepolia.etherscan.io",
        },
        chainId: 11155111,
      },
      {
        network: "polygon",
        urls: {
          apiURL: "https://api.etherscan.io/v2/api?chainid=137",
          browserURL: "https://polygonscan.com",
        },
        chainId: 137,
      },
      {
        network: "polygontest",
        urls: {
          apiURL: "https://api.etherscan.io/v2/api?chainid=80002&module=contract&action=verifysourcecode",
          browserURL: "https://amoy.polygonscan.com",
        },
        chainId: 80002,
      },
      {
        network: "duckchainTest",
        chainId: 202105,
        urls: {
          apiURL: "https://testnet-scan.duckchain.io/api",
          browserURL: "https://testnet-scan.duckchain.io/",
        },
      },
    ],
  },
};

export default config;
