// tasks/deploy-ifu.ts
import { task, types } from "hardhat/config";
import { HardhatRuntimeEnvironment } from "hardhat/types";
import fs from "fs";
import path from "path";

// 部署状态保存文件
const DEPLOYMENT_STATE_FILE = "ifu-deployment-state.json";

interface IFUDeploymentState {
  network: string;
  chainId: number;
  contractAddress?: string;
  deploymentTx?: string;
  blockNumber?: number;
  deployer?: string;
  verified?: boolean;
  timestamp?: number;
  contractInfo?: {
    name: string;
    symbol: string;
    decimals: number;
    ifuPerBlock: string;
    initialBlock: string;
  };
}

// ==================== 工具函数 ====================

/**
 * 保存部署状态
 */
function saveDeploymentState(state: IFUDeploymentState) {
  const filePath = path.join(__dirname, "..", DEPLOYMENT_STATE_FILE);
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
  console.log("💾 部署状态已保存到", DEPLOYMENT_STATE_FILE);
}

/**
 * 读取部署状态
 */
function loadDeploymentState(network: string): IFUDeploymentState | null {
  const filePath = path.join(__dirname, "..", DEPLOYMENT_STATE_FILE);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const state = JSON.parse(fs.readFileSync(filePath, "utf-8")) as IFUDeploymentState;
  if (state.network !== network) {
    console.log("⚠️  网络不匹配，将开始新的部署");
    return null;
  }

  return state;
}

/**
 * 延迟函数
 */
async function delay(ms: number) {
  console.log(`   ⏸️  等待 ${ms / 1000} 秒...`);
  await new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 获取区块链浏览器 URL
 */
function getExplorerUrl(chainId: number, address: string): string {
  const explorers: { [key: number]: string } = {
    1: `https://etherscan.io/address/${address}`,
    11155111: `https://sepolia.etherscan.io/address/${address}`,
    5: `https://goerli.etherscan.io/address/${address}`,
    137: `https://polygonscan.com/address/${address}`,
    97: `https://testnet.bscscan.com/address/${address}`,
    80001: `https://mumbai.polygonscan.com/address/${address}`,
  };
  
  return explorers[chainId] || `https://etherscan.io/address/${address}`;
}

/**
 * 获取交易浏览器 URL
 */
function getExplorerTxUrl(chainId: number, txHash: string): string {
  const explorers: { [key: number]: string } = {
    1: `https://etherscan.io/tx/${txHash}`,
    11155111: `https://sepolia.etherscan.io/tx/${txHash}`,
    5: `https://goerli.etherscan.io/tx/${txHash}`,
    137: `https://polygonscan.com/tx/${txHash}`,
    97: `https://testnet.bscscan.com/tx/${txHash}`,
    80001: `https://mumbai.polygonscan.com/tx/${txHash}`,
  };
  
  return explorers[chainId] || `https://etherscan.io/tx/${txHash}`;
}

// ==================== 主部署任务 ====================

task("deploy-ifu", "部署 ImmutableFactUnit 合约")
  .addOptionalParam("confirmations", "等待的确认区块数", 5, types.int)
  .addFlag("verify", "部署后自动验证合约")
  .addFlag("resume", "从上次失败处继续部署")
  .setAction(async (taskArgs, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre;
    const { confirmations, verify, resume } = taskArgs;

    console.log("\n" + "=".repeat(70));
    console.log("🚀 ImmutableFactUnit 合约部署任务");
    console.log("=".repeat(70));

    // 获取网络信息
    const networkInfo = await ethers.provider.getNetwork();
    const chainId = Number(networkInfo.chainId);
    const networkName = network.name;

    console.log("\n📋 部署配置:");
    console.log("├─ 网络名称:", networkName);
    console.log("├─ Chain ID:", chainId);
    console.log("├─ 确认区块数:", confirmations);
    console.log("└─ 自动验证:", verify ? "是" : "否");

    // 检查是否需要恢复部署
    let state: IFUDeploymentState | null = null;
    if (resume) {
      state = loadDeploymentState(networkName);
      if (state && state.contractAddress) {
        console.log("\n✅ 发现已部署的合约:");
        console.log("├─ 合约地址:", state.contractAddress);
        console.log("├─ 部署时间:", new Date(state.timestamp!).toLocaleString());
        console.log("└─ 已验证:", state.verified ? "是" : "否");
        
        if (!state.verified && verify) {
          console.log("\n🔍 执行合约验证...");
          await hre.run("verify:verify", {
            address: state.contractAddress,
            constructorArguments: [],
          });
          state.verified = true;
          saveDeploymentState(state);
        }
        return;
      }
    }

    // 初始化部署状态
    state = {
      network: networkName,
      chainId: chainId,
      timestamp: Date.now(),
    };

    // ==================== 第一步：部署合约 ====================
    
    console.log("\n" + "=".repeat(70));
    console.log("📝 步骤 1/3: 部署 ImmutableFactUnit 合约");
    console.log("=".repeat(70));

    const [deployer] = await ethers.getSigners();
    const balance = await ethers.provider.getBalance(deployer.address);

    console.log("\n👤 部署账户信息:");
    console.log("├─ 地址:", deployer.address);
    console.log("└─ 余额:", ethers.formatEther(balance), "ETH");

    // 检查余额
    if (balance < ethers.parseEther("0.001")) {
      throw new Error("❌ 账户余额不足，至少需要 0.001 ETH");
    }

    // 获取合约工厂
    const IFU = await ethers.getContractFactory("ImmutableFactUnit");

    // 估算 Gas
    console.log("\n⛽ Gas 估算:");
    const deployTx = await IFU.getDeployTransaction();
    const estimatedGas = await ethers.provider.estimateGas(deployTx);
    const feeData = await ethers.provider.getFeeData();
    
    console.log("├─ 估算 Gas:", estimatedGas.toString());
    if (feeData.gasPrice) {
      const estimatedCost = estimatedGas * feeData.gasPrice;
      console.log("├─ Gas 价格:", ethers.formatUnits(feeData.gasPrice, "gwei"), "Gwei");
      console.log("└─ 预估费用:", ethers.formatEther(estimatedCost), "ETH");
    }

    // 部署合约
    console.log("\n🔨 正在部署合约...");
    const ifu = await IFU.deploy();
    
    console.log("⏳ 等待交易打包...");
    await ifu.waitForDeployment();
    
    const contractAddress = await ifu.getAddress();
    const deploymentTx = ifu.deploymentTransaction();
    
    if (!deploymentTx) {
      throw new Error("❌ 无法获取部署交易信息");
    }

    console.log("✅ 合约已部署!");
    console.log("├─ 合约地址:", contractAddress);
    console.log("└─ 交易哈希:", deploymentTx.hash);

    // 保存部署状态
    state.contractAddress = contractAddress;
    state.deploymentTx = deploymentTx.hash;
    state.deployer = deployer.address;
    saveDeploymentState(state);

    // ==================== 第二步：等待确认 ====================
    
    console.log("\n" + "=".repeat(70));
    console.log(`📝 步骤 2/3: 等待 ${confirmations} 个区块确认`);
    console.log("=".repeat(70));

    const receipt = await deploymentTx.wait(confirmations);
    
    if (!receipt) {
      throw new Error("❌ 无法获取交易收据");
    }

    console.log("\n✅ 交易已确认!");
    console.log("├─ 区块号:", receipt.blockNumber);
    console.log("├─ Gas 使用:", receipt.gasUsed.toString());
    console.log("└─ 状态:", receipt.status === 1 ? "成功" : "失败");

    // 更新状态
    state.blockNumber = receipt.blockNumber;
    saveDeploymentState(state);

    // ==================== 第三步：读取合约信息 ====================
    
    console.log("\n" + "=".repeat(70));
    console.log("📝 步骤 3/3: 读取合约信息");
    console.log("=".repeat(70));

    console.log("\n📊 正在读取合约信息...");
    const [name, symbol, decimals, ifuPerBlock, lastBlock, totalSupply] = await Promise.all([
      ifu.name(),
      ifu.symbol(),
      ifu.decimals(),
      ifu.IFU_PER_BLOCK(),
      ifu.lastBlock(),
      ifu.totalSupply()
    ]);

    console.log("\n✅ 合约信息:");
    console.log("├─ 代币名称:", name);
    console.log("├─ 代币符号:", symbol);
    console.log("├─ 代币精度:", decimals);
    console.log("├─ 每区块产出:", ethers.formatEther(ifuPerBlock), "IFU");
    console.log("├─ 初始区块:", lastBlock.toString());
    console.log("└─ 总供应量:", ethers.formatEther(totalSupply), "IFU");

    // 保存合约信息
    state.contractInfo = {
      name: name,
      symbol: symbol,
      decimals: Number(decimals),
      ifuPerBlock: ethers.formatEther(ifuPerBlock),
      initialBlock: lastBlock.toString()
    };
    saveDeploymentState(state);

    // ==================== 显示区块链浏览器链接 ====================
    
    console.log("\n🌐 区块链浏览器:");
    console.log("├─ 合约地址:", getExplorerUrl(chainId, contractAddress));
    console.log("└─ 交易详情:", getExplorerTxUrl(chainId, deploymentTx.hash));

    // ==================== 验证合约 ====================
    
    if (verify) {
      console.log("\n" + "=".repeat(70));
      console.log("🔍 验证合约源码");
      console.log("=".repeat(70));

      console.log("\n⏳ 等待 30 秒后开始验证...");
      await delay(30000);

      try {
        await hre.run("verify:verify", {
          address: contractAddress,
          constructorArguments: [],
        });
        
        console.log("✅ 合约验证成功!");
        state.verified = true;
        saveDeploymentState(state);
        
      } catch (error: any) {
        if (error.message.includes("already verified")) {
          console.log("ℹ️  合约已经验证过了");
          state.verified = true;
          saveDeploymentState(state);
        } else {
          console.log("⚠️  自动验证失败，请手动验证:");
          console.log(`   npx hardhat verify --network ${networkName} ${contractAddress}`);
          console.log("\n   错误信息:", error.message);
        }
      }
    } else {
      console.log("\n💡 提示: 使用以下命令验证合约:");
      console.log(`   npx hardhat verify --network ${networkName} ${contractAddress}`);
    }

    // ==================== 部署完成 ====================
    
    console.log("\n" + "=".repeat(70));
    console.log("🎉 部署完成!");
    console.log("=".repeat(70));

    console.log("\n📋 部署摘要:");
    console.log("├─ 网络:", networkName);
    console.log("├─ Chain ID:", chainId);
    console.log("├─ 合约地址:", contractAddress);
    console.log("├─ 部署者:", deployer.address);
    console.log("├─ 区块号:", receipt.blockNumber);
    console.log("└─ 已验证:", state.verified ? "是" : "否");

    console.log("\n💾 部署信息已保存到:", DEPLOYMENT_STATE_FILE);
    
    console.log("\n📝 下一步:");
    console.log("1. 更新 DApp 配置文件 (dapp/config.js)");
    console.log("2. 将合约地址替换为:", contractAddress);
    console.log("3. 部署 DApp 到 Vercel/Netlify");

    console.log("\n" + "=".repeat(70) + "\n");
  });

// ==================== 验证任务 ====================

task("verify-ifu", "验证已部署的 IFU 合约")
  .addOptionalParam("address", "合约地址", "", types.string)
  .setAction(async (taskArgs, hre: HardhatRuntimeEnvironment) => {
    const { network } = hre;
    let contractAddress = taskArgs.address;

    console.log("\n🔍 IFU 合约验证任务");

    // 如果没有提供地址，尝试从部署状态读取
    if (!contractAddress) {
      const state = loadDeploymentState(network.name);
      if (state && state.contractAddress) {
        contractAddress = state.contractAddress;
        console.log("📂 从部署状态文件读取合约地址:", contractAddress);
      } else {
        throw new Error("❌ 请提供合约地址或确保存在部署状态文件");
      }
    }

    console.log("📍 合约地址:", contractAddress);
    console.log("⏳ 开始验证...\n");

    try {
      await hre.run("verify:verify", {
        address: contractAddress,
        constructorArguments: [],
      });
      
      console.log("\n✅ 合约验证成功!");
      
      // 更新状态
      const state = loadDeploymentState(network.name);
      if (state) {
        state.verified = true;
        saveDeploymentState(state);
      }
      
    } catch (error: any) {
      if (error.message.includes("already verified")) {
        console.log("\nℹ️  合约已经验证过了");
      } else {
        throw error;
      }
    }
  });

// ==================== 查询任务 ====================

task("ifu-info", "查询 IFU 合约信息")
  .addOptionalParam("address", "合约地址", "", types.string)
  .setAction(async (taskArgs, hre: HardhatRuntimeEnvironment) => {
    const { ethers, network } = hre;
    let contractAddress = taskArgs.address;

    console.log("\n📊 IFU 合约信息查询");

    // 如果没有提供地址，尝试从部署状态读取
    if (!contractAddress) {
      const state = loadDeploymentState(network.name);
      if (state && state.contractAddress) {
        contractAddress = state.contractAddress;
      } else {
        throw new Error("❌ 请提供合约地址或确保存在部署状态文件");
      }
    }

    console.log("📍 合约地址:", contractAddress);

    // 连接到合约
    const IFU = await ethers.getContractAt("ImmutableFactUnit", contractAddress);

    // 读取信息
    console.log("\n⏳ 正在读取合约数据...");
    
    const [
      name,
      symbol,
      decimals,
      totalSupply,
      ifuCounter,
      unclaimedIFU,
      lastBlock,
      ifuPerBlock,
      currentBlock
    ] = await Promise.all([
      IFU.name(),
      IFU.symbol(),
      IFU.decimals(),
      IFU.totalSupply(),
      IFU.ifuCounter(),
      IFU.unclaimedIFU(),
      IFU.lastBlock(),
      IFU.IFU_PER_BLOCK(),
      ethers.provider.getBlockNumber()
    ]);

    console.log("\n" + "=".repeat(70));
    console.log("📋 基本信息:");
    console.log("├─ 代币名称:", name);
    console.log("├─ 代币符号:", symbol);
    console.log("└─ 代币精度:", decimals);

    console.log("\n💰 供应信息:");
    console.log("├─ 总供应量:", ethers.formatEther(totalSupply), "IFU");
    console.log("├─ 待领取 IFU:", ethers.formatEther(unclaimedIFU), "IFU");
    console.log("└─ 每区块产出:", ethers.formatEther(ifuPerBlock), "IFU");

    console.log("\n📊 统计信息:");
    console.log("├─ 写入次数:", ifuCounter.toString());
    console.log("├─ 上次结算区块:", lastBlock.toString());
    console.log("├─ 当前区块:", currentBlock);
    console.log("└─ 累积区块数:", currentBlock - Number(lastBlock));

    // 计算累积的 IFU
    const accumulatedBlocks = BigInt(currentBlock) - lastBlock;
    const accumulatedIFU = accumulatedBlocks * ifuPerBlock + unclaimedIFU;
    console.log("\n💎 下次写入可获得:", ethers.formatEther(accumulatedIFU), "IFU");

    console.log("=".repeat(70) + "\n");
  });

export {};
