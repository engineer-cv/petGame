// 检查脚本跑在 Node 里：只声明用到的那一点（不装 @types/node）
declare const process: { exit(code?: number): never };
