// IFU 合约配置文件
const IFU_CONFIG = {
    // ⚠️ 部署后请替换为实际的合约地址
    contractAddress: "0x6C201b0D19d98D54A3Be54EC94eeb728a1410e97",
    
    // ✅ 目标网络配置（修改这里来切换网络）
    targetChainId: 11155111,  // 11155111 = Sepolia, 1 = Ethereum Mainnet, 97 = BSC Testnet
    
    // 合约 ABI
    contractABI: [
        "function write() external returns (uint256 ifuid, uint256 blockNumber, uint256 blockTimestamp)",
        "function getRecord(uint256 ifuid) external view returns (address writer, uint256 blockNumber, uint256 blockTimestamp, uint256 reward)",
        "function ifuCounter() external view returns (uint256)",
        "function totalSupply() external view returns (uint256)",
        "function balanceOf(address account) external view returns (uint256)",
        "function unclaimedIFU() external view returns (uint256)",
        "function lastBlock() external view returns (uint256)",
        "function IFU_PER_BLOCK() external view returns (uint256)",
        "function name() external view returns (string)",
        "function symbol() external view returns (string)",
        "function decimals() external view returns (uint8)",
        "function transfer(address to, uint256 amount) external returns (bool)",
        "function approve(address spender, uint256 amount) external returns (bool)",
        "function transferFrom(address from, address to, uint256 amount) external returns (bool)",
        "function allowance(address owner, address spender) external view returns (uint256)",
        "event WriteSuccess(address indexed writer, uint256 indexed ifuid, uint256 blockNumber, uint256 blockTimestamp, uint256 reward)",
        "event Transfer(address indexed from, address indexed to, uint256 value)",
        "event Approval(address indexed owner, address indexed spender, uint256 value)"
    ],
    
    // 网络配置（包含RPC信息）
    networks: {
        1: {
            name: "Ethereum Mainnet",
            explorerUrl: "https://etherscan.io",
            rpcUrl: "https://eth.llamarpc.com",
            nativeCurrency: {
                name: "ETH",
                symbol: "ETH",
                decimals: 18
            }
        },
        11155111: {
            name: "Sepolia Testnet",
            explorerUrl: "https://sepolia.etherscan.io",
            rpcUrl: "https://rpc.sepolia.org",
            nativeCurrency: {
                name: "ETH",
                symbol: "ETH",
                decimals: 18
            }
        },
        97: {
            name: "BSC Testnet",
            explorerUrl: "https://testnet.bscscan.com",
            rpcUrl: "https://rpc.ankr.com/bsc_testnet_chapel",
            nativeCurrency: {
                name: "BNB",
                symbol: "BNB",
                decimals: 18
            }
        }
    }
};

const GAS_CONFIG = {
    write: 150000,
    transfer: 65000,
    approve: 50000
};
