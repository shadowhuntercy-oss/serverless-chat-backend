export class HealthCheckService {
    constructor() {}

    public checkHealth(): { status: string; message: string; timestamp: string } {
        return {
            status: 'ok',
            message: 'Serverless API is running',
            timestamp: new Date().toISOString()
        };
    }
}

const healthCheckService = new HealthCheckService();
export default healthCheckService;