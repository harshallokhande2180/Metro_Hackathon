import { Module } from '@nestjs/common';
import { ServeStaticModule } from '@nestjs/serve-static';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { DatabaseModule } from './database/database.module';
import { EventsModule } from './events/events.module';
import { NodesModule } from './nodes/nodes.module';
import { PartsModule } from './parts/parts.module';
import { IngestionModule } from './ingestion/ingestion.module';
import { SosModule } from './sos/sos.module';
import { AnalyticsModule } from './analytics/analytics.module';

const frontendDist = path.join(process.cwd(), '..', 'frontend', 'dist');
const staticImports = fs.existsSync(frontendDist)
  ? [
      ServeStaticModule.forRoot({
        rootPath: frontendDist,
        exclude: ['/api/{*path}', '/socket.io/{*path}'],
      }),
    ]
  : [];

@Module({
  imports: [
    ...staticImports,
    DatabaseModule,
    EventsModule,
    NodesModule,
    PartsModule,
    IngestionModule,
    SosModule,
    AnalyticsModule,
  ],
})
export class AppModule {}
