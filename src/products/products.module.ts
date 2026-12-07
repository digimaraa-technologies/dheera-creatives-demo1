import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminProductsController } from './admin-products.controller';
import { ProductPagesController } from './product-pages.controller';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [AuthModule, UploadsModule],
  controllers: [ProductsController, AdminProductsController, ProductPagesController],
  providers: [ProductsService],
})
export class ProductsModule {}
