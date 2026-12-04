import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from './user.entity';
import { Role } from './role.entity';

import { UsersService } from './users.service';
import { UsersController } from './users.controller';

@Module({
     imports: [TypeOrmModule.forFeature([User, Role])],

     providers: [UsersService],
     controllers: [UsersController],
     exports: [UsersService, TypeOrmModule],
})

export class UsersModule {}
