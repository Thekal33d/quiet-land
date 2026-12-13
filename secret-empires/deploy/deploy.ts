import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  // The bot operator signs botTurn for bot seats. Defaults to the deployer; override with BOT_OPERATOR.
  const operator = process.env.BOT_OPERATOR ?? deployer;

  const deployed = await deploy("SecretEmpires", {
    from: deployer,
    args: [operator],
    log: true,
  });

  console.log(`SecretEmpires contract: ${deployed.address} (bot operator ${operator})`);
};
export default func;
func.id = "deploy_secretEmpires";
func.tags = ["SecretEmpires"];
