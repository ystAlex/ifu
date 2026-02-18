// 全局变量
let provider;
let signer;
let contract;
let userAddress;
let currentChainId;

// 状态管理
const state = {
    connected: false,
    loading: false
};

// ========== 初始化 ==========

window.addEventListener('load', async () => {
    console.log('DApp 已加载');
    console.log('目标网络:', getNetworkName(IFU_CONFIG.targetChainId));

    if (typeof window.ethereum === 'undefined') {
        showStatus('请安装 MetaMask 钱包', 'disconnected');
        return;
    }

    window.ethereum.on('accountsChanged', handleAccountsChanged);
    window.ethereum.on('chainChanged', handleChainChanged);

    document.getElementById('connectBtn').addEventListener('click', connectWallet);
    document.getElementById('writeBtn').addEventListener('click', writeData);
    document.getElementById('verifyBtn').addEventListener('click', verifyRecord);
    document.getElementById('refreshCounterBtn').addEventListener('click', refreshCounter);

    checkConnection();
});

// ========== 网络切换函数 ==========

async function switchToTargetNetwork() {
    const targetChainId = IFU_CONFIG.targetChainId;
    const targetNetwork = IFU_CONFIG.networks[targetChainId];
    
    if (!targetNetwork) {
        throw new Error(`未配置网络 Chain ID: ${targetChainId}`);
    }

    const chainIdHex = '0x' + targetChainId.toString(16);

    try {
        // 尝试切换到目标网络
        await window.ethereum.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: chainIdHex }],
        });
        console.log('✅ 已切换到', targetNetwork.name);
        return true;
    } catch (switchError) {
        // 如果网络不存在，尝试添加
        if (switchError.code === 4902) {
            try {
                await window.ethereum.request({
                    method: 'wallet_addEthereumChain',
                    params: [
                        {
                            chainId: chainIdHex,
                            chainName: targetNetwork.name,
                            nativeCurrency: targetNetwork.nativeCurrency,
                            rpcUrls: [targetNetwork.rpcUrl],
                            blockExplorerUrls: [targetNetwork.explorerUrl]
                        }
                    ],
                });
                console.log('✅ 已添加并切换到', targetNetwork.name);
                return true;
            } catch (addError) {
                console.error('添加网络失败:', addError);
                throw new Error('无法添加网络: ' + addError.message);
            }
        } else if (switchError.code === 4001) {
            throw new Error('用户拒绝切换网络');
        } else {
            throw switchError;
        }
    }
}

// ========== 钱包连接 ==========

async function connectWallet() {
    try {
        // 请求连接
        const accounts = await window.ethereum.request({
            method: 'eth_requestAccounts'
        });

        if (accounts.length === 0) {
            showStatus('未找到账户', 'disconnected');
            return;
        }

        // 初始化 provider
        provider = new ethers.providers.Web3Provider(window.ethereum);
        signer = provider.getSigner();
        userAddress = await signer.getAddress();

        // 获取当前网络
        const network = await provider.getNetwork();
        currentChainId = network.chainId;

        console.log('当前网络 Chain ID:', currentChainId);
        console.log('目标网络 Chain ID:', IFU_CONFIG.targetChainId);

        // ✅ 检查网络是否正确，如果不正确则自动切换
        if (currentChainId !== IFU_CONFIG.targetChainId) {
            showStatus(`⚠️ 正在切换到 ${getNetworkName(IFU_CONFIG.targetChainId)}...`, 'connected');
            
            try {
                await switchToTargetNetwork();
                
                // 切换成功后重新初始化
                provider = new ethers.providers.Web3Provider(window.ethereum);
                signer = provider.getSigner();
                const newNetwork = await provider.getNetwork();
                currentChainId = newNetwork.chainId;
                
                showStatus(`✅ 已切换到 ${getNetworkName(currentChainId)}`, 'connected');
            } catch (error) {
                showStatus('❌ 网络切换失败: ' + error.message, 'disconnected');
                return;
            }
        }

        // 初始化合约
        contract = new ethers.Contract(
            IFU_CONFIG.contractAddress,
            IFU_CONFIG.contractABI,
            signer
        );

        // 更新 UI
        state.connected = true;
        updateUI();
        showStatus(`✅ 已连接到 ${getNetworkName(currentChainId)}`, 'connected');

        // 加载余额和计数器
        await loadBalance();
        await refreshCounter();

    } catch (error) {
        console.error('连接失败:', error);
        showStatus('❌ 连接失败: ' + error.message, 'disconnected');
    }
}

async function checkConnection() {
    try {
        if (typeof window.ethereum === 'undefined') return;

        const accounts = await window.ethereum.request({
            method: 'eth_accounts'
        });

        if (accounts.length > 0) {
            await connectWallet();
        }
    } catch (error) {
        console.error('检查连接失败:', error);
    }
}

// ========== 写入功能 ==========

async function writeData() {
    if (!state.connected) {
        showStatus('请先连接钱包', 'disconnected');
        return;
    }

    // ✅ 再次检查网络（防止用户手动切换）
    const network = await provider.getNetwork();
    if (network.chainId !== IFU_CONFIG.targetChainId) {
        showStatus(`⚠️ 请切换到 ${getNetworkName(IFU_CONFIG.targetChainId)}`, 'disconnected');
        try {
            await switchToTargetNetwork();
            // 重新初始化
            provider = new ethers.providers.Web3Provider(window.ethereum);
            signer = provider.getSigner();
            contract = new ethers.Contract(
                IFU_CONFIG.contractAddress,
                IFU_CONFIG.contractABI,
                signer
            );
        } catch (error) {
            return;
        }
    }

    if (state.loading) return;

    try {
        state.loading = true;
        updateWriteButton('处理中...', true);

        let gasEstimate;
        try {
            gasEstimate = await contract.estimateGas.write();
        } catch (e) {
            gasEstimate = ethers.BigNumber.from(150000);
        }

        const tx = await contract.write({
            gasLimit: gasEstimate.mul(130).div(100)
        });

        showStatus('⏳ 交易已提交，等待确认...', 'connected');
        updateWriteButton('等待确认...', true);

        console.log('交易 hash:', tx.hash);

        const receipt = await tx.wait(1);
        console.log('交易已确认');

        await Promise.all([refreshCounter(), loadBalance()]);

        let eventData = null;

        if (receipt.events && receipt.events.length > 0) {
            const writeEvent = receipt.events.find(e => e.event === 'WriteSuccess');
            if (writeEvent && writeEvent.args) {
                eventData = writeEvent.args;
            }
        }

        if (!eventData && receipt.logs && receipt.logs.length > 0) {
            const iface = new ethers.utils.Interface([
                "event WriteSuccess(address indexed writer, uint256 indexed ifuid, uint256 blockNumber, uint256 blockTimestamp, uint256 reward)"
            ]);

            for (const log of receipt.logs) {
                try {
                    const parsed = iface.parseLog(log);
                    if (parsed.name === 'WriteSuccess') {
                        eventData = parsed.args;
                        break;
                    }
                } catch (e) {}
            }
        }

        if (!eventData) {
            const currentCounter = await contract.ifuCounter();
            const block = await provider.getBlock(receipt.blockNumber);

            showWriteSuccess({
                ifuid: currentCounter.toString(),
                blockNumber: receipt.blockNumber.toString(),
                blockTimestamp: new Date(block.timestamp * 1000).toLocaleString('zh-CN'),
                txHash: receipt.transactionHash,
                reward: '查询中...'
            });

            try {
                const [writer, blockNum, timestamp, reward] = await contract.getRecord(currentCounter);
                const rewardElement = document.querySelector('#resultModal .info-value:last-child');
                if (rewardElement) {
                    rewardElement.textContent = ethers.utils.formatEther(reward) + ' IFU';
                }
            } catch (e) {
                console.error('查询奖励失败:', e);
            }
        } else {
            showWriteSuccess({
                ifuid: eventData.ifuid.toString(),
                blockNumber: eventData.blockNumber.toString(),
                blockTimestamp: new Date(eventData.blockTimestamp.toNumber() * 1000).toLocaleString('zh-CN'),
                txHash: receipt.transactionHash,
                reward: ethers.utils.formatEther(eventData.reward)
            });
        }

        showStatus('✅ 写入成功！', 'connected');
        document.getElementById('writeData').value = '';

    } catch (error) {
        console.error('写入失败:', error);

        let errorMsg;
        if (error.code === 4001 || error.code === 'ACTION_REJECTED') {
            errorMsg = '用户取消了交易';
        } else if (error.message && error.message.includes('insufficient funds')) {
            errorMsg = 'ETH 余额不足，无法支付 Gas';
        } else if (error.message && error.message.includes('UNPREDICTABLE_GAS_LIMIT')) {
            errorMsg = '合约执行失败，请检查网络是否正确';
        } else {
            errorMsg = error.reason || error.message || '未知错误';
            if (errorMsg.length > 100) errorMsg = errorMsg.substring(0, 100) + '...';
        }

        showStatus('❌ ' + errorMsg, 'disconnected');

    } finally {
        state.loading = false;
        updateWriteButton('写入区块链', false);
    }
}

// ========== 验证功能 ==========

async function verifyRecord() {
    const ifuidInput = document.getElementById('ifuidInput').value.trim();

    if (!ifuidInput || isNaN(ifuidInput) || parseInt(ifuidInput) < 1) {
        showStatus('❌ 请输入有效的 IFUID（正整数）', 'disconnected');
        return;
    }

    const ifuidNum = parseInt(ifuidInput);

    try {
        updateVerifyButton('查询中...', true);

        let queryContract;
        if (state.connected) {
            queryContract = contract;
        } else {
            const targetNetwork = IFU_CONFIG.networks[IFU_CONFIG.targetChainId];
            const readProvider = new ethers.providers.JsonRpcProvider(targetNetwork.rpcUrl);
            queryContract = new ethers.Contract(
                IFU_CONFIG.contractAddress,
                IFU_CONFIG.contractABI,
                readProvider
            );
        }

        console.log('查询 IFUID:', ifuidNum);

        try {
            const [writer, blockNumber, blockTimestamp, reward] = await queryContract.getRecord(ifuidNum);

            document.getElementById('resultIfuid').textContent = ifuidNum;
            document.getElementById('resultBlock').textContent = blockNumber.toString();
            document.getElementById('resultTimestamp').textContent =
                new Date(blockTimestamp.toNumber() * 1000).toLocaleString('zh-CN');

            const rewardInEther = ethers.utils.formatEther(reward);
            document.getElementById('resultReward').textContent =
                parseFloat(rewardInEther).toFixed(4) + ' IFU';

            document.getElementById('resultWriter').textContent = writer;

            document.getElementById('verifyResult').style.display = 'block';
            showStatus('✅ 查询成功', 'connected');

        } catch (error) {
            if (error.message && error.message.includes('out of range')) {
                const currentCounter = await queryContract.ifuCounter();
                showStatus(
                    `❌ IFUID ${ifuidNum} 不存在，当前最大 IFUID 为 ${currentCounter.toString()}`,
                    'disconnected'
                );
            } else {
                throw error;
            }
            document.getElementById('verifyResult').style.display = 'none';
        }

    } catch (error) {
        console.error('查询失败:', error);
        showStatus('❌ 查询失败: ' + (error.reason || error.message), 'disconnected');
    } finally {
        updateVerifyButton('查询记录', false);
    }
}

// ========== 刷新计数器 ==========

async function refreshCounter() {
    if (!state.connected) return;
    try {
        const counter = await contract.ifuCounter();
        document.getElementById('counterDisplay').textContent = counter.toString();
    } catch (error) {
        console.error('刷新计数器失败:', error);
        document.getElementById('counterDisplay').textContent = '错误';
    }
}

// ========== 加载余额 ==========

async function loadBalance() {
    if (!state.connected) return;
    try {
        const balance = await contract.balanceOf(userAddress);
        document.getElementById('ifuBalance').textContent =
            parseFloat(ethers.utils.formatEther(balance)).toFixed(4) + ' IFU';
    } catch (error) {
        console.error('加载余额失败:', error);
    }
}

// ========== UI 更新 ==========

function updateUI() {
    const connectBtn = document.getElementById('connectBtn');
    const connectText = document.getElementById('connectText');
    const accountInfo = document.getElementById('accountInfo');
    const writeBtn = document.getElementById('writeBtn');
    const verifyBtn = document.getElementById('verifyBtn');

    if (state.connected) {
        connectText.textContent = '已连接';
        connectBtn.disabled = true;
        accountInfo.style.display = 'block';
        writeBtn.disabled = false;
        verifyBtn.disabled = false;

        document.getElementById('accountAddress').textContent =
            userAddress.slice(0, 6) + '...' + userAddress.slice(-4);
        document.getElementById('networkName').textContent = getNetworkName(currentChainId);
    } else {
        connectText.textContent = '连接 MetaMask';
        connectBtn.disabled = false;
        accountInfo.style.display = 'none';
        writeBtn.disabled = true;
        verifyBtn.disabled = false;
    }
}

function updateWriteButton(text, disabled) {
    const writeBtn = document.getElementById('writeBtn');
    const writeText = document.getElementById('writeText');
    writeText.innerHTML = disabled && text.includes('...')
        ? text + ' <span class="loading"></span>'
        : text;
    writeBtn.disabled = disabled;
}

function updateVerifyButton(text, disabled) {
    const verifyBtn = document.getElementById('verifyBtn');
    verifyBtn.textContent = text;
    verifyBtn.disabled = disabled;
}

// ========== 状态提示 ==========

function showStatus(message, type) {
    const status = document.getElementById('status');
    status.textContent = message;
    status.className = 'status show ' + type;
    setTimeout(() => { status.classList.remove('show'); }, 6000);
}

// ========== 弹窗 ==========

function showWriteSuccess(data) {
    document.getElementById('modalIfuid').textContent = data.ifuid;
    document.getElementById('modalBlock').textContent = data.blockNumber;
    document.getElementById('modalTimestamp').textContent = data.blockTimestamp;

    const explorerUrl = getExplorerUrl();
    const hash = data.txHash;
    document.getElementById('modalTxHash').innerHTML =
        `<a href="${explorerUrl}/tx/${hash}" target="_blank" style="color: var(--primary);">${hash.slice(0, 10)}...${hash.slice(-8)}</a>`;

    document.getElementById('resultModal').classList.add('show');
}

function closeModal() {
    document.getElementById('resultModal').classList.remove('show');
}

// ========== 工具函数 ==========

function getNetworkName(chainId) {
    const network = IFU_CONFIG.networks[chainId];
    return network ? network.name : `Chain ID: ${chainId}`;
}

function getExplorerUrl() {
    const network = IFU_CONFIG.networks[currentChainId];
    return network ? network.explorerUrl : 'https://etherscan.io';
}

// ========== 事件处理 ==========

function handleAccountsChanged(accounts) {
    if (accounts.length === 0) {
        state.connected = false;
        updateUI();
        showStatus('账户已断开连接', 'disconnected');
    } else {
        window.location.reload();
    }
}

function handleChainChanged() {
    window.location.reload();
}
