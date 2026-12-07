import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { PublicCatalogQueryDto } from '../common/catalog-query.dto';
import { Paginated } from '../common/pagination';
import { PublicServiceDto, ServicesService } from './services.service';

@Controller('api/services')
@UseGuards(ThrottlerGuard)
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  list(
    @Query() query: PublicCatalogQueryDto,
  ): Promise<Paginated<PublicServiceDto>> {
    return this.services.listPublic(query);
  }

  @Get(':slug')
  bySlug(@Param('slug') slug: string): Promise<PublicServiceDto> {
    return this.services.findBySlug(slug);
  }
}
