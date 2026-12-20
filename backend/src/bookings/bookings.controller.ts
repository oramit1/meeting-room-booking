import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { ClockService } from '../common/clock.service.js';
import { toBookingView, toMyBookingView } from './booking.mapper.js';
import { BookingsService } from './bookings.service.js';
import { CreateBookingDto } from './dto/create-booking.dto.js';
import { ListBookingsQueryDto } from './dto/list-bookings-query.dto.js';

@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly clock: ClockService,
  ) {}

  @Get()
  async findForDay(@Query() query: ListBookingsQueryDto, @CurrentUser() user: AuthenticatedUser) {
    const bookings = await this.bookingsService.findActiveForDay(query.date);
    return {
      serverTime: this.clock.now().toISOString(),
      bookings: bookings.map((booking) => toBookingView(booking, user)),
    };
  }

  @Get('me')
  async findMine(@CurrentUser() user: AuthenticatedUser) {
    const bookings = await this.bookingsService.findForUser(user.id);
    return {
      serverTime: this.clock.now().toISOString(),
      bookings: bookings.map((booking) => toMyBookingView(booking)),
    };
  }

  @Post()
  async create(
    @Body() body: CreateBookingDto,
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { booking, created } = await this.bookingsService.create(user.id, body);
    // 201 for a new booking, 200 when an idempotent retry returns the existing one.
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return { serverTime: this.clock.now().toISOString(), booking: toBookingView(booking, user) };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    const booking = await this.bookingsService.cancel(user, id);
    return { serverTime: this.clock.now().toISOString(), booking: toBookingView(booking, user) };
  }
}
