import { ChainId } from '@uniswap/sdk-core'
import * as cdk from 'aws-cdk-lib'
import { CfnOutput, SecretValue, Stack, StackProps, Stage, StageProps } from 'aws-cdk-lib'
import * as chatbot from 'aws-cdk-lib/aws-chatbot'
import { BuildEnvironmentVariableType } from 'aws-cdk-lib/aws-codebuild'
import { PipelineNotificationEvents } from 'aws-cdk-lib/aws-codepipeline'
import * as sm from 'aws-cdk-lib/aws-secretsmanager'
import { CodeBuildStep, CodePipeline, CodePipelineSource } from 'aws-cdk-lib/pipelines'
import { Construct } from 'constructs'
import dotenv from 'dotenv'
import 'source-map-support/register'
import { SUPPORTED_CHAINS } from '../lib/handlers/injector-sor'
import { STAGE } from '../lib/util/stage'
import { RoutingAPIStack } from './stacks/routing-api-stack'

dotenv.config()

export class RoutingAPIStage extends Stage {
  public readonly url: CfnOutput

  constructor(
    scope: Construct,
    id: string,
    props: StageProps & {
      jsonRpcProviders: { [chainName: string]: string }
      provisionedConcurrency: number
      ethGasStationInfoUrl: string
      chatbotSNSArn?: string
      stage: string
      internalApiKey?: string
      route53Arn?: string
      pinata_key?: string
      pinata_secret?: string
      hosted_zone?: string
      tenderlyUser: string
      tenderlyProject: string
      tenderlyAccessKey: string
      tenderlyNodeApiKey: string
      unicornSecret: string
      alchemyQueryKey?: string
      decentralizedNetworkApiKey?: string
      uniGraphQLEndpoint: string
      uniGraphQLHeaderOrigin: string
    }
  ) {
    super(scope, id, props)
    const {
      jsonRpcProviders,
      provisionedConcurrency,
      ethGasStationInfoUrl,
      chatbotSNSArn,
      stage,
      internalApiKey,
      route53Arn,
      pinata_key,
      pinata_secret,
      hosted_zone,
      tenderlyUser,
      tenderlyProject,
      tenderlyAccessKey,
      tenderlyNodeApiKey,
      unicornSecret,
      alchemyQueryKey,
      decentralizedNetworkApiKey,
      uniGraphQLEndpoint,
      uniGraphQLHeaderOrigin,
    } = props

    const { url } = new RoutingAPIStack(this, 'RoutingAPI', {
      jsonRpcProviders,
      provisionedConcurrency,
      ethGasStationInfoUrl,
      chatbotSNSArn,
      stage,
      internalApiKey,
      route53Arn,
      pinata_key,
      pinata_secret,
      hosted_zone,
      tenderlyUser,
      tenderlyProject,
      tenderlyAccessKey,
      tenderlyNodeApiKey,
      unicornSecret,
      alchemyQueryKey,
      decentralizedNetworkApiKey,
      uniGraphQLEndpoint,
      uniGraphQLHeaderOrigin,
    })
    this.url = url
  }
}

export class RoutingAPIPipeline extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props)

    const code = CodePipelineSource.gitHub('Uniswap/routing-api', 'main', {
      authentication: SecretValue.secretsManager('github-token-2'),
    })

    const synthStep = new CodeBuildStep('Synth', {
      input: code,
      buildEnvironment: {
        environmentVariables: {
          NPM_TOKEN: {
            value: 'npm-private-repo-access-token',
            type: BuildEnvironmentVariableType.SECRETS_MANAGER,
          },
        },
      },
      commands: [
        'echo "//registry.npmjs.org/:_authToken=${NPM_TOKEN}" > .npmrc && npm ci',
        'npm run build',
        'npx cdk synth',
      ],
    })

    const pipeline = new CodePipeline(this, 'RoutingAPIPipeline', {
      // The pipeline name
      pipelineName: 'RoutingAPI',
      crossAccountKeys: true,
      synth: synthStep,
    })

    // Secrets are stored in secrets manager in the pipeline account. Accounts we deploy to
    // have been granted permissions to access secrets via resource policies.

    const jsonRpcProvidersSecret = sm.Secret.fromSecretAttributes(this, 'RPCProviderUrls', {
      // The main secrets use our Infura RPC urls
      secretCompleteArn:
        'arn:aws:secretsmanager:us-east-2:644039819003:secret:routing-api-rpc-urls-json-primary-ixS8mw',

      /*
      The backup secrets mostly use our Alchemy RPC urls
      However Alchemy does not support Rinkeby, Ropsten, and Kovan
      So those chains are set to our Infura RPC urls
      When switching to the backups,
      we must set the multicall chunk size to 50 so that optimism
      does not bug out on Alchemy's end
      */
      //secretCompleteArn: arn:aws:secretsmanager:us-east-2:644039819003:secret:routing-api-rpc-urls-json-backup-D2sWoe
    })

    // Secret that controls the access to the debugging query string params
    const unicornSecrets = sm.Secret.fromSecretAttributes(this, 'DebugConfigUnicornSecrets', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:debug-config-unicornsecrets-jvmCsq',
    })

    const tenderlyCreds = sm.Secret.fromSecretAttributes(this, 'TenderlyCreds', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:tenderly-api-wQaI2R',
    })

    const ethGasStationInfoUrl = sm.Secret.fromSecretAttributes(this, 'ETHGasStationUrl', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:eth-gas-station-info-url-ulGncX',
    })

    const pinataApi = sm.Secret.fromSecretAttributes(this, 'PinataAPI', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:pinata-api-key-UVLAfM',
    })
    const route53Arn = sm.Secret.fromSecretAttributes(this, 'Route53Arn', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:Route53Arn-elRmmw',
    })

    const pinataSecret = sm.Secret.fromSecretAttributes(this, 'PinataSecret', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:pinata-secret-svGaPt',
    })

    const hostedZone = sm.Secret.fromSecretAttributes(this, 'HostedZone', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:hosted-zone-JmPDNV',
    })

    const internalApiKey = sm.Secret.fromSecretAttributes(this, 'internal-api-key', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:routing-api-internal-api-key-Z68NmB',
    })

    const routingApiNewSecrets = sm.Secret.fromSecretAttributes(this, 'RoutingApiNewSecrets', {
      secretCompleteArn: 'arn:aws:secretsmanager:us-east-2:644039819003:secret:RoutingApiNewSecrets-7EijpM',
    })

    // Load RPC provider URLs from AWS secret
    let jsonRpcProviders = {} as { [chainId: string]: string }
    SUPPORTED_CHAINS.forEach((chainId: ChainId) => {
      const key = `WEB3_RPC_${chainId}`
      jsonRpcProviders[key] = jsonRpcProvidersSecret.secretValueFromJson(key).toString()
      new CfnOutput(this, key, {
        value: jsonRpcProviders[key],
      })
    })

    // Load RPC provider URLs from AWS secret (for RPC Gateway)
    const RPC_GATEWAY_PROVIDERS = [
      // Optimism
      // 'INFURA_10',
      'QUICKNODE_10',
      'ALCHEMY_10',
      // Polygon
      'QUICKNODE_137',
      // 'INFURA_137',
      'ALCHEMY_137',
      // Celo
      'QUICKNODE_42220',
      // 'INFURA_42220',
      // Avalanche
      // 'INFURA_43114',
      'QUICKNODE_43114',
      'NIRVANA_43114',
      // BNB
      'QUICKNODE_56',
      // Base
      'QUICKNODE_8453',
      // 'INFURA_8453',
      'ALCHEMY_8453',
      'NIRVANA_8453',
      // Sepolia
      // 'INFURA_11155111',
      'ALCHEMY_11155111',
      // Arbitrum
      // 'INFURA_42161',
      'QUICKNODE_42161',
      'NIRVANA_42161',
      'ALCHEMY_42161',
      // Ethereum
      // 'INFURA_1',
      'QUICKNODE_1',
      'NIRVANA_1',
      'ALCHEMY_1',
      'QUICKNODERETH_1',
      // Blast
      'QUICKNODE_81457',
      // 'INFURA_81457',
      // ZORA
      'QUICKNODE_7777777',
      // ZkSync
      'QUICKNODE_324',
      'ALCHEMY_324',
      // Abstract testnet
      'WEB3_RPC_GATEWAY_11124',
      // Abstract mainnet
      'WEB3_RPC_GATEWAY_2741',
      // Zero
      'WEB3_RPC_GATEWAY_543210',
      // CUSTOM Base
      'WEB3_RPC_GATEWAY_8453',
      // BOB
      'WEB3_RPC_GATEWAY_60808',
      // CYBER
      'WEB3_RPC_GATEWAY_7560',
      // SHAPE
      'WEB3_RPC_GATEWAY_360',
      // INK
      'WEB3_RPC_GATEWAY_57073',
      // REDSTONE
      'WEB3_RPC_GATEWAY_690',
      'WEB3_RPC_GATEWAY_17069',
      // ANIME TESTNET
      'WEB3_RPC_GATEWAY_6900',
      'WEB3_RPC_GATEWAY_69000',
    ]
    for (const provider of RPC_GATEWAY_PROVIDERS) {
      jsonRpcProviders[provider] = jsonRpcProvidersSecret.secretValueFromJson(provider).toString()
      new CfnOutput(this, provider, {
        value: jsonRpcProviders[provider],
      })
    }

    // Beta us-east-2
    const betaUsEast2Stage = new RoutingAPIStage(this, 'beta-us-east-2', {
      env: { account: '145079444317', region: 'us-east-2' },
      jsonRpcProviders: jsonRpcProviders,
      internalApiKey: internalApiKey.secretValue.toString(),
      provisionedConcurrency: 1,
      ethGasStationInfoUrl: ethGasStationInfoUrl.secretValue.toString(),
      stage: STAGE.BETA,
      route53Arn: route53Arn.secretValueFromJson('arn').toString(),
      pinata_key: pinataApi.secretValueFromJson('pinata-api-key').toString(),
      pinata_secret: pinataSecret.secretValueFromJson('secret').toString(),
      hosted_zone: hostedZone.secretValueFromJson('zone').toString(),
      tenderlyUser: tenderlyCreds.secretValueFromJson('tenderly-user').toString(),
      tenderlyProject: tenderlyCreds.secretValueFromJson('tenderly-project').toString(),
      tenderlyAccessKey: tenderlyCreds.secretValueFromJson('tenderly-access-key').toString(),
      tenderlyNodeApiKey: tenderlyCreds.secretValueFromJson('tenderly-node-api-key').toString(),
      unicornSecret: unicornSecrets.secretValueFromJson('debug-config-unicorn-key').toString(),
      alchemyQueryKey: routingApiNewSecrets.secretValueFromJson('alchemy-query-key').toString(),
      decentralizedNetworkApiKey: routingApiNewSecrets.secretValueFromJson('decentralized-network-api-key').toString(),
      uniGraphQLEndpoint: routingApiNewSecrets.secretValueFromJson('uni-graphql-endpoint').toString(),
      uniGraphQLHeaderOrigin: routingApiNewSecrets.secretValueFromJson('uni-graphql-header-origin').toString(),
    })

    const betaUsEast2AppStage = pipeline.addStage(betaUsEast2Stage)

    this.addIntegTests(code, betaUsEast2Stage, betaUsEast2AppStage)

    // Prod us-east-2
    const prodUsEast2Stage = new RoutingAPIStage(this, 'prod-us-east-2', {
      env: { account: '606857263320', region: 'us-east-2' },
      jsonRpcProviders: jsonRpcProviders,
      internalApiKey: internalApiKey.secretValue.toString(),
      provisionedConcurrency: 70,
      ethGasStationInfoUrl: ethGasStationInfoUrl.secretValue.toString(),
      chatbotSNSArn: 'arn:aws:sns:us-east-2:644039819003:SlackChatbotTopic',
      stage: STAGE.PROD,
      route53Arn: route53Arn.secretValueFromJson('arn').toString(),
      pinata_key: pinataApi.secretValueFromJson('pinata-api-key').toString(),
      pinata_secret: pinataSecret.secretValueFromJson('secret').toString(),
      hosted_zone: hostedZone.secretValueFromJson('zone').toString(),
      tenderlyUser: tenderlyCreds.secretValueFromJson('tenderly-user').toString(),
      tenderlyProject: tenderlyCreds.secretValueFromJson('tenderly-project').toString(),
      tenderlyAccessKey: tenderlyCreds.secretValueFromJson('tenderly-access-key').toString(),
      tenderlyNodeApiKey: tenderlyCreds.secretValueFromJson('tenderly-node-api-key').toString(),
      unicornSecret: unicornSecrets.secretValueFromJson('debug-config-unicorn-key').toString(),
      alchemyQueryKey: routingApiNewSecrets.secretValueFromJson('alchemy-query-key').toString(),
      decentralizedNetworkApiKey: routingApiNewSecrets.secretValueFromJson('decentralized-network-api-key').toString(),
      uniGraphQLEndpoint: routingApiNewSecrets.secretValueFromJson('uni-graphql-endpoint').toString(),
      uniGraphQLHeaderOrigin: routingApiNewSecrets.secretValueFromJson('uni-graphql-header-origin').toString(),
    })

    const prodUsEast2AppStage = pipeline.addStage(prodUsEast2Stage)

    this.addIntegTests(code, prodUsEast2Stage, prodUsEast2AppStage)

    const slackChannel = chatbot.SlackChannelConfiguration.fromSlackChannelConfigurationArn(
      this,
      'SlackChannel',
      'arn:aws:chatbot::644039819003:chat-configuration/slack-channel/eng-ops-slack-chatbot'
    )

    pipeline.buildPipeline()
    pipeline.pipeline.notifyOn('NotifySlack', slackChannel, {
      events: [PipelineNotificationEvents.PIPELINE_EXECUTION_FAILED],
    })
  }

  private addIntegTests(
    sourceArtifact: cdk.pipelines.CodePipelineSource,
    routingAPIStage: RoutingAPIStage,
    applicationStage: cdk.pipelines.StageDeployment
  ) {
    const testAction = new CodeBuildStep(`IntegTests-${routingAPIStage.stageName}`, {
      projectName: `IntegTests-${routingAPIStage.stageName}`,
      input: sourceArtifact,
      envFromCfnOutputs: {
        UNISWAP_ROUTING_API: routingAPIStage.url,
      },
      buildEnvironment: {
        environmentVariables: {
          NPM_TOKEN: {
            value: 'npm-private-repo-access-token',
            type: BuildEnvironmentVariableType.SECRETS_MANAGER,
          },
          ARCHIVE_NODE_RPC: {
            value: 'archive-node-rpc-url-default-kms',
            type: BuildEnvironmentVariableType.SECRETS_MANAGER,
          },
        },
      },
      commands: [
        'echo "//registry.npmjs.org/:_authToken=${NPM_TOKEN}" > .npmrc && npm ci',
        'echo "UNISWAP_ROUTING_API=${UNISWAP_ROUTING_API}" > .env',
        'echo "ARCHIVE_NODE_RPC=${ARCHIVE_NODE_RPC}" >> .env',
        'npm install',
        'npm run build',
        'npm run test:e2e',
      ],
    })

    applicationStage.addPost(testAction)
  }
}

const app = new cdk.App()

const jsonRpcProviders = {
  WEB3_RPC_1: process.env.WEB3_RPC_1!,
  WEB3_RPC_11155111: process.env.WEB3_RPC_11155111!,
  WEB3_RPC_44787: process.env.WEB3_RPC_44787!,
  WEB3_RPC_80001: process.env.WEB3_RPC_80001!,
  WEB3_RPC_81457: process.env.WEB3_RPC_81457!,
  WEB3_RPC_42161: process.env.WEB3_RPC_42161!,
  WEB3_RPC_421613: process.env.WEB3_RPC_421613!,
  WEB3_RPC_10: process.env.WEB3_RPC_10!,
  WEB3_RPC_137: process.env.WEB3_RPC_137!,
  WEB3_RPC_42220: process.env.WEB3_RPC_42220!,
  WEB3_RPC_43114: process.env.WEB3_RPC_43114!,
  WEB3_RPC_56: process.env.WEB3_RPC_56!,
  WEB3_RPC_8453: process.env.WEB3_RPC_8453!,
  WEB3_RPC_324: process.env.WEB3_RPC_324!,
  WEB3_RPC_11124: process.env.WEB3_RPC_11124!,
  WEB3_RPC_543210: process.env.WEB3_RPC_543210!,
  WEB3_RPC_60808: process.env.WEB3_RPC_60808!,
  WEB3_RPC_7560: process.env.WEB3_RPC_7560!,
  WEB3_RPC_360: process.env.WEB3_RPC_360!,
  WEB3_RPC_57073: process.env.WEB3_RPC_57073!,
  WEB3_RPC_690: process.env.WEB3_RPC_690!,
  WEB3_RPC_17069: process.env.WEB3_RPC_17069!,
  WEB3_RPC_2741: process.env.WEB3_RPC_2741!,
  WEB3_RPC_69000: process.env.WEB3_RPC_69000!,
  WEB3_RPC_6900: process.env.WEB3_RPC_6900!,
  WEB3_RPC_34443: process.env.WEB3_RPC_34443!,
  // The followings are for RPC Gateway
  // Optimism
  // INFURA_10: process.env.INFURA_10!,
  QUICKNODE_10: process.env.QUICKNODE_10!,
  ALCHEMY_10: process.env.ALCHEMY_10!,
  // Polygon
  QUICKNODE_137: process.env.QUICKNODE_137!,
  // INFURA_137: process.env.INFURA_137!,
  ALCHEMY_137: process.env.ALCHEMY_137!,
  // Celo
  QUICKNODE_42220: process.env.QUICKNODE_42220!,
  // INFURA_42220: process.env.INFURA_42220!,
  // Avalanche
  // INFURA_43114: process.env.INFURA_43114!,
  QUICKNODE_43114: process.env.QUICKNODE_43114!,
  NIRVANA_43114: process.env.NIRVANA_43114!,
  // BNB
  QUICKNODE_56: process.env.QUICKNODE_56!,
  // Base
  QUICKNODE_8453: process.env.QUICKNODE_8453!,
  // INFURA_8453: process.env.INFURA_8453!,
  ALCHEMY_8453: process.env.ALCHEMY_8453!,
  NIRVANA_8453: process.env.NIRVANA_8453!,
  // Sepolia
  // INFURA_11155111: process.env.INFURA_11155111!,
  ALCHEMY_11155111: process.env.ALCHEMY_11155111!,
  // Arbitrum
  // INFURA_42161: process.env.INFURA_42161!,
  QUICKNODE_42161: process.env.QUICKNODE_42161!,
  NIRVANA_42161: process.env.NIRVANA_42161!,
  ALCHEMY_42161: process.env.ALCHEMY_42161!,
  // Ethereum
  // INFURA_1: process.env.INFURA_1!,
  QUICKNODE_1: process.env.QUICKNODE_1!,
  QUICKNODERETH_1: process.env.QUICKNODERETH_1!,
  NIRVANA_1: process.env.NIRVANA_1!,
  ALCHEMY_1: process.env.ALCHEMY_1!,
  // Blast
  QUICKNODE_81457: process.env.QUICKNODE_81457!,
  // INFURA_81457: process.env.INFURA_81457!,
  // Zora
  QUICKNODE_7777777: process.env.QUICKNODE_7777777!,
  // ZkSync
  QUICKNODE_324: process.env.QUICKNODE_324!,
  ALCHEMY_324: process.env.ALCHEMY_324!,
  // Abstract
  WEB3_RPC_GATEWAY_11124: process.env.WEB3_RPC_GATEWAY_11124!,
  WEB3_RPC_GATEWAY_2741: process.env.WEB3_RPC_GATEWAY_2741!,
  // Zero
  WEB3_RPC_GATEWAY_543210: process.env.WEB3_RPC_GATEWAY_543210!,
  // CUSTOM Base
  WEB3_RPC_GATEWAY_8453: process.env.WEB3_RPC_GATEWAY_8453!,
  // BOB
  WEB3_RPC_GATEWAY_60808: process.env.WEB3_RPC_GATEWAY_60808!,
  // CYBER
  WEB3_RPC_GATEWAY_7560: process.env.WEB3_RPC_GATEWAY_7560!,
  // SHAPE
  WEB3_RPC_GATEWAY_360: process.env.WEB3_RPC_GATEWAY_360!,
  // INK
  WEB3_RPC_GATEWAY_57073: process.env.WEB3_RPC_GATEWAY_57073!,
  // REDSTONE
  WEB3_RPC_GATEWAY_690: process.env.WEB3_RPC_GATEWAY_690!,
  WEB3_RPC_GATEWAY_17069: process.env.WEB3_RPC_GATEWAY_17069!,
  // ANIME
  WEB3_RPC_GATEWAY_69000: process.env.WEB3_RPC_GATEWAY_69000!,
  // ANIME TESTNET
  WEB3_RPC_GATEWAY_6900: process.env.WEB3_RPC_GATEWAY_6900!,
  // MODE
  WEB3_RPC_GATEWAY_34443: process.env.WEB3_RPC_GATEWAY_34443!,
}

// Infra feature flags (deploy-time env vars). Each part is enabled unless its env var is 'false'.
//   ENABLE_MONITORING           default for the next four flags (e.g. 'false' in staging accounts)
//   ENABLE_DASHBOARDS           CloudWatch dashboards
//   ENABLE_CONTRIBUTOR_INSIGHTS CloudWatch Contributor Insights rules
//   ENABLE_ALARMS               CloudWatch alarms (RPC provider fallback alarms are always kept)
//   ENABLE_LAMBDA_INSIGHTS      Lambda Insights layer and IAM policy
//   ENABLE_CHATBOT              alarm notifications to CHATBOT_SNS_ARN
//   ENABLE_WAF                  WAF IP throttling Web ACL on API Gateway
// An unset or empty env var falls back to the default, so e.g. ENABLE_MONITORING=false + ENABLE_ALARMS=true keeps only alarms.
const readFlag = (name: string, fallback = true): boolean => {
  const value = process.env[name]?.trim().toLowerCase()
  return value ? value !== 'false' : fallback
}
const enableMonitoring = readFlag('ENABLE_MONITORING')

// Local dev stack
new RoutingAPIStack(app, 'RoutingAPIStack', {
  jsonRpcProviders: jsonRpcProviders,
  provisionedConcurrency: process.env.PROVISION_CONCURRENCY ? parseInt(process.env.PROVISION_CONCURRENCY) : 0,
  throttlingOverride: process.env.THROTTLE_PER_FIVE_MINS,
  enableDashboards: readFlag('ENABLE_DASHBOARDS', enableMonitoring),
  enableContributorInsights: readFlag('ENABLE_CONTRIBUTOR_INSIGHTS', enableMonitoring),
  enableAlarms: readFlag('ENABLE_ALARMS', enableMonitoring),
  enableLambdaInsights: readFlag('ENABLE_LAMBDA_INSIGHTS', enableMonitoring),
  enableWaf: readFlag('ENABLE_WAF'),
  ethGasStationInfoUrl: process.env.ETH_GAS_STATION_INFO_URL!,
  // Alarm notifications are sent only when the topic ARN is set and ENABLE_CHATBOT is not 'false'
  chatbotSNSArn: readFlag('ENABLE_CHATBOT') ? process.env.CHATBOT_SNS_ARN : undefined,
  stage: STAGE.LOCAL,
  internalApiKey: 'test-api-key',
  route53Arn: process.env.ROLE_ARN,
  pinata_key: process.env.PINATA_API_KEY!,
  pinata_secret: process.env.PINATA_API_SECRET!,
  hosted_zone: process.env.HOSTED_ZONE!,
  tenderlyUser: process.env.TENDERLY_USER!,
  tenderlyProject: process.env.TENDERLY_PROJECT!,
  tenderlyAccessKey: process.env.TENDERLY_ACCESS_KEY!,
  tenderlyNodeApiKey: process.env.TENDERLY_NODE_API_KEY!,
  unicornSecret: process.env.UNICORN_SECRET!,
  uniGraphQLEndpoint: process.env.GQL_URL!,
  uniGraphQLHeaderOrigin: process.env.GQL_H_ORGN!,
})

// export const alarmConfig = {
//   chainsMonitored: process.env.CHAINS_MONITORED
//   ? process.env.CHAINS_MONITORED.split(',')
//       .map((id) => Number(id) as ChainId)
//       .filter((id): id is ChainId => !!id)
//   : [],
// }

new RoutingAPIPipeline(app, 'RoutingAPIPipelineStack', {
  env: { account: '644039819003', region: 'us-east-2' },
})
