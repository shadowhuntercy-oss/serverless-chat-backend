import { DynamoDBClient, DynamoDBClientConfig } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

let documentClient: DynamoDBDocumentClient | undefined;

export interface DynamoDBClientOptions extends DynamoDBClientConfig {
  /**
   * Enables DynamoDB Document Client marshalling options.
   * Defaults are chosen for typical repository CRUD usage.
   */
  marshallOptions?: {
    removeUndefinedValues?: boolean;
    convertEmptyValues?: boolean;
    convertClassInstanceToMap?: boolean;
  };
  unmarshallOptions?: {
    wrapNumbers?: boolean;
  };
}

export function createDynamoDBDocumentClient(
  options: DynamoDBClientOptions = {},
): DynamoDBDocumentClient {
  const {
    marshallOptions,
    unmarshallOptions,
    endpoint = process.env.DYNAMODB_ENDPOINT,
    region = process.env.AWS_REGION ?? process.env.REGION,
    ...clientConfig
  } = options;

  const client = new DynamoDBClient({
    ...clientConfig,
    ...(region ? { region } : {}),
    ...(endpoint ? { endpoint } : {}),
  });

  return DynamoDBDocumentClient.from(client, {
    marshallOptions: {
      removeUndefinedValues: true,
      convertEmptyValues: false,
      convertClassInstanceToMap: true,
      ...marshallOptions,
    },
    unmarshallOptions: {
      wrapNumbers: false,
      ...unmarshallOptions,
    },
  });
}

export function getDynamoDBDocumentClient(): DynamoDBDocumentClient {
  if (!documentClient) {
    documentClient = createDynamoDBDocumentClient();
  }

  return documentClient;
}

export function setDynamoDBDocumentClient(client: DynamoDBDocumentClient): void {
  documentClient = client;
}

export function resetDynamoDBDocumentClient(): void {
  documentClient = undefined;
}
