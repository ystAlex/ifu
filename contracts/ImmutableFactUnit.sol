// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title Immutable Fact Unit (IFU)
 * @notice 不可升级、无管理员、永久冻结的 ERC20 合约
 * @dev 核心功能：记录写入行为，进行代币结算
 *
 * 设计原则：
 * - 合约部署后永久冻结，无任何权限角色
 * - 唯一功能是记录写入行为并分配全局递增编号（IFUID）
 * - 代币生成完全依赖区块自然推进
 * - 每个区块首次写入者获得全部累积 IFU
 * - 同区块后续写入仅获得递增的 IFUID
 *
 * 核心机制：
 * - 使用 lastBlock 同时完成两个功能：
 *   1. 记录上次结算的区块高度（用于计算累积）
 *   2. 判断当前区块是否已结算（lastBlock < block.number 表示首次）
 * - 不存储任何历史记录，完全依赖当前状态判断
 */
contract ImmutableFactUnit {
    // ============ ERC20 基础状态变量 ============

    /// @notice 代币名称，部署后永久不可变
    string public constant name = "Immutable Fact Unit";

    /// @notice 代币符号，部署后永久不可变
    string public constant symbol = "IFU";

    /// @notice 代币精度，固定为 18 位小数
    uint8 public constant decimals = 18;

    /// @notice 代币总供应量，仅通过内部 _mint 函数增加
    uint256 public totalSupply;

    /// @notice 账户余额映射
    mapping(address => uint256) public balanceOf;

    /// @notice 授权额度映射：owner => spender => amount
    mapping(address => mapping(address => uint256)) public allowance;

    // ============ IFU 核心状态变量（最小化） ============

    /// @notice 单条写入记录
    struct Record {
        address writer; // 写入者地址
        uint256 blockNumber; // 写入时的区块高度
        uint256 blockTimestamp; // 写入时的区块时间戳
        uint256 reward; // 获得的 IFU 奖励（同块非首次为 0）
    }

    /// @notice IFUID => Record 的映射，永久存储每次写入
    /// @dev ifuid 从 1 开始，0 表示未写入
    mapping(uint256 => Record) private _records;

    /// @notice 全局递增编号计数器，每次成功写入后递增 1
    /// @dev 初始值为 0，第一次写入后变为 1
    uint256 public ifuCounter;

    /// @notice 未被领取的 IFU 累积池（单位：wei）
    /// @dev 当区块内无写入时累积，有写入时清零
    uint256 public unclaimedIFU;

    /// @notice 上一次发生代币结算的区块高度
    /// @dev 初始值为部署区块高度
    /// @dev 同时用于判断当前区块是否已结算：
    ///      - 如果 lastBlock < block.number：当前区块首次写入
    ///      - 如果 lastBlock == block.number：当前区块后续写入
    uint256 public lastBlock;

    /// @notice 每个区块生成的 IFU 数量（常量，单位：wei）
    /// @dev 目标年化发行量约 730 万 IFU
    /// 计算：7,300,000 IFU/年 ÷ 365 天 ÷ 86400 秒 × 12 秒/区块 ≈ 2.777777777777777777 IFU/区块
    uint256 public constant IFU_PER_BLOCK = 2777777777777777777;

    // ============ ERC20 标准事件 ============

    /// @notice 代币转账事件
    event Transfer(address indexed from, address indexed to, uint256 value);

    /// @notice 授权额度变更事件
    event Approval(
        address indexed owner,
        address indexed spender,
        uint256 value
    );

    // ============ IFU 核心事件 ============

    /// @notice 写入成功事件
    /// @param writer 写入者地址
    /// @param ifuid 本次写入对应的全局递增编号
    /// @param blockNumber 写入发生的区块高度
    /// @param blockTimestamp 写入发生的区块时间戳
    event WriteSuccess(
        address indexed writer,
        uint256 indexed ifuid,
        uint256 blockNumber,
        uint256 blockTimestamp,
        uint256 reward
    );

    // ============ 构造函数 ============

    /**
     * @notice 合约构造函数，仅在部署时执行一次
     * @dev 初始化 lastBlock 为部署区块高度
     *      不进行任何代币铸造
     *      不触发任何写入逻辑
     */
    constructor() {
        lastBlock = block.number;
    }

    // ============ 核心写入函数 ============

    /**
     * @notice 唯一的写入函数，记录"写入行为发生了"这一不可逆事实
     * @dev 执行流程（原子性，不可分割）：
     *      1. 计算自上次结算以来应生成的 IFU 总量
     *      2. 判断当前区块是否为首次写入（通过 lastBlock < block.number）
     *      3. 如果是首次写入：
     *         - 将全部累积 IFU（历史 + 当前区块）一次性分配给调用者
     *         - 执行 ERC20 铸造
     *         - 清零 unclaimedIFU
     *         - 更新 lastBlock 为当前区块（标记已结算）
     *      4. 如果不是首次写入：
     *         - 不分配任何代币
     *         - lastBlock 已经是当前区块，无需更新
     *      5. 递增 ifuCounter
     *      6. 返回 IFUID、区块高度、区块时间戳
     *
     * @return ifuid 本次写入对应的全局递增编号
     * @return blockNumber 当前区块高度
     * @return blockTimestamp 当前区块时间戳
     * @dev non-payable, any ETH sent will revert
     *
     * 允许的调用方式：
     * - calldata 为空
     * - calldata 包含任意内容（文本、二进制数据等）
     * - 极端高频调用
     *
     * 失败情况（完全回滚，不留任何痕迹）：
     * - Gas 不足
     * - 任何导致 revert 的情况
     * - 交易未被打包上链
     */
    function write()
        external
        returns (uint256 ifuid, uint256 blockNumber, uint256 blockTimestamp)
    {
        // -------- 第一步：计算应生成的 IFU 总量 --------

        // 计算区块高度差
        uint256 blockDelta = block.number - lastBlock;

        // 计算本次应生成的 IFU（可能为 0，如果在同一区块内）
        uint256 newIFU = blockDelta * IFU_PER_BLOCK;

        // -------- 第二步：判断是否为当前区块的首次写入 --------

        uint256 reward = 0;

        if (lastBlock < block.number) {
            // ========== 当前区块首次写入 ==========

            // 计算总奖励：历史累积 + 当前区块产出
            uint256 totalReward = unclaimedIFU + newIFU;

            // 首次写入者获得全部累积 IFU
            reward = totalReward;

            // 执行 ERC20 铸造（如果奖励大于 0）
            if (reward > 0) {
                _mint(msg.sender, reward);
            }

            // 清零累积池
            unclaimedIFU = 0;

            // 更新 lastBlock 为当前区块（标记当前区块已结算）
            lastBlock = block.number;
        } else {
            // ========== 当前区块非首次写入 ==========

            // 不分配任何代币
            reward = 0;

            // lastBlock 已经等于 block.number，无需更新
            // unclaimedIFU 已在首次写入时清零，保持不变
        }

        // -------- 第三步：递增 IFUID（关键：必须在所有可能 revert 的操作之后）--------

        ifuCounter++;

        // -------- 第四步：准备返回值 --------

        ifuid = ifuCounter;
        blockNumber = block.number;
        blockTimestamp = block.timestamp;

        _records[ifuid] = Record({
            writer: msg.sender,
            blockNumber: blockNumber,
            blockTimestamp: blockTimestamp,
            reward: reward
        });

        // -------- 第五步：抛出事件 --------

        emit WriteSuccess(
            msg.sender,
            ifuid,
            blockNumber,
            blockTimestamp,
            reward
        );

        // -------- 第六步：返回固定的三个值 --------

        return (ifuid, blockNumber, blockTimestamp);
    }

    // ============ 内部 ERC20 铸造函数 ============

    /**
     * @notice 内部铸造函数，仅在 write() 函数内部调用
     * @dev 增加目标地址余额和总供应量
     *      抛出 Transfer 事件（from 地址为 0x0）
     * @param to 接收代币的地址
     * @param amount 铸造数量（单位：wei）
     */
    function _mint(address to, uint256 amount) private {
        // 禁止铸造到零地址
        require(to != address(0), "IFU: mint to zero address");

        // 增加总供应量（使用默认的溢出检查）
        totalSupply += amount;

        // 增加目标地址余额（使用默认的溢出检查）
        balanceOf[to] += amount;

        // 抛出 ERC20 标准 Transfer 事件
        emit Transfer(address(0), to, amount);
    }

    // ============ ERC20 标准函数 ============

    /**
     * @notice 转账函数
     * @param to 接收地址
     * @param amount 转账数量
     * @return 是否成功
     */
    function transfer(address to, uint256 amount) external returns (bool) {
        require(to != address(0), "IFU: transfer to zero address");
        require(balanceOf[msg.sender] >= amount, "IFU: insufficient balance");

        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;

        emit Transfer(msg.sender, to, amount);
        return true;
    }

    /**
     * @notice 授权函数
     * @param spender 被授权地址
     * @param amount 授权额度
     * @return 是否成功
     */
    function approve(address spender, uint256 amount) external returns (bool) {
        require(spender != address(0), "IFU: approve to zero address");

        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);

        return true;
    }

    /**
     * @notice 授权转账函数
     * @param from 转出地址
     * @param to 接收地址
     * @param amount 转账数量
     * @return 是否成功
     */
    function transferFrom(
        address from,
        address to,
        uint256 amount
    ) external returns (bool) {
        require(to != address(0), "IFU: transfer to zero address");
        require(balanceOf[from] >= amount, "IFU: insufficient balance");
        require(
            allowance[from][msg.sender] >= amount,
            "IFU: insufficient allowance"
        );

        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        allowance[from][msg.sender] -= amount;

        emit Transfer(from, to, amount);
        return true;
    }

    /**
     * @notice 根据 IFUID 查询写入记录
     * @param ifuid 要查询的全局递增编号（从 1 开始）
     * @return writer 写入者地址
     * @return blockNumber 写入时的区块高度
     * @return blockTimestamp 写入时的区块时间戳（Unix 秒）
     * @return reward 写入者获得的 IFU 奖励（单位 wei，同块非首次为 0）
     * @dev 如果 ifuid 超出范围或尚未写入，返回零值（writer 为 address(0)）
     */
    function getRecord(
        uint256 ifuid
    )
        external
        view
        returns (
            address writer,
            uint256 blockNumber,
            uint256 blockTimestamp,
            uint256 reward
        )
    {
        require(ifuid >= 1 && ifuid <= ifuCounter, "IFU: ifuid out of range");
        Record storage r = _records[ifuid];
        return (r.writer, r.blockNumber, r.blockTimestamp, r.reward);
    }

    receive() external payable {
        revert("IFU: ETH not accepted");
    }
    fallback() external payable {
        revert("IFU: ETH not accepted");
    }
}
