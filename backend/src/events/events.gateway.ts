import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  handleConnection(_client: Socket): void {
    // Client connected for live SOS updates
  }

  handleDisconnect(_client: Socket): void {
    // Client disconnected
  }

  emitSosCreated(payload: unknown): void {
    this.server?.emit('sos:new', payload);
  }

  emitSosUpdated(payload: unknown): void {
    this.server?.emit('sos:updated', payload);
  }

  emitInventoryUpdated(payload: unknown): void {
    this.server?.emit('inventory:updated', payload);
  }
}
