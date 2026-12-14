import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Body,
} from "@nestjs/common";
import {
  CreateCommentSchema,
  CreatePostSchema,
  CursorQuerySchema,
  MarkNotificationsReadSchema,
  UserSearchQuerySchema,
} from "@forja/shared";
import { CurrentUser } from "../auth/current-user.decorator";
import type { JwtUser } from "../auth/jwt-user";
import { zodParse } from "../common/zod";
import { SocialService } from "./social.service";

/** Contratos sociales (plan fase 2 §4). Todo lo invisible responde 404. */
@Controller()
export class SocialController {
  constructor(private readonly social: SocialService) {}

  @Get("feed")
  feed(@CurrentUser() user: JwtUser, @Query() query: unknown) {
    const { cursor } = zodParse(CursorQuerySchema, query);
    return this.social.feed(user.id, cursor);
  }

  @Post("posts")
  createPost(@CurrentUser() user: JwtUser, @Body() body: unknown) {
    return this.social.createPost(user.id, zodParse(CreatePostSchema, body));
  }

  @Delete("posts/:id")
  @HttpCode(204)
  deletePost(@CurrentUser() user: JwtUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.social.deletePost(user.id, id);
  }

  @Get("posts/:id")
  postDetail(@CurrentUser() user: JwtUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.social.postDetail(user.id, id);
  }

  @Post("posts/:id/like")
  @HttpCode(204)
  like(@CurrentUser() user: JwtUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.social.like(user.id, id);
  }

  @Delete("posts/:id/like")
  @HttpCode(204)
  unlike(@CurrentUser() user: JwtUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.social.unlike(user.id, id);
  }

  @Get("posts/:id/comments")
  comments(
    @CurrentUser() user: JwtUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: unknown,
  ) {
    const { cursor } = zodParse(CursorQuerySchema, query);
    return this.social.comments(user.id, id, cursor);
  }

  @Post("posts/:id/comments")
  createComment(
    @CurrentUser() user: JwtUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    return this.social.createComment(user.id, id, zodParse(CreateCommentSchema, body));
  }

  @Delete("comments/:id")
  @HttpCode(204)
  deleteComment(@CurrentUser() user: JwtUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.social.deleteComment(user.id, id);
  }

  /* ===== Notificaciones ===== */

  @Get("notifications")
  notifications(@CurrentUser() user: JwtUser, @Query() query: unknown) {
    const { cursor } = zodParse(CursorQuerySchema, query);
    return this.social.notifications(user.id, cursor);
  }

  @Get("notifications/unread-count")
  unreadCount(@CurrentUser() user: JwtUser) {
    return this.social.unreadCount(user.id);
  }

  @Post("notifications/read")
  @HttpCode(204)
  markRead(@CurrentUser() user: JwtUser, @Body() body: unknown) {
    const { ids } = zodParse(MarkNotificationsReadSchema, body ?? {});
    return this.social.markNotificationsRead(user.id, ids);
  }

  /* ===== Usuarios ===== */

  /** GET /users?q= y /users/suggestions: declaradas ANTES de /users/:username. */
  @Get("users")
  searchUsers(@CurrentUser() user: JwtUser, @Query() query: unknown) {
    const { q } = zodParse(UserSearchQuerySchema, query);
    return this.social.searchUsers(user.id, q);
  }

  @Get("users/suggestions")
  suggestions(@CurrentUser() user: JwtUser) {
    return this.social.suggestions(user.id);
  }

  @Get("users/:username")
  profile(@CurrentUser() user: JwtUser, @Param("username") username: string) {
    return this.social.getProfile(user.id, username);
  }

  @Get("users/:username/posts")
  profilePosts(
    @CurrentUser() user: JwtUser,
    @Param("username") username: string,
    @Query() query: unknown,
  ) {
    const { cursor } = zodParse(CursorQuerySchema, query);
    return this.social.profilePosts(user.id, username, cursor);
  }

  @Post("users/:username/follow")
  @HttpCode(204)
  follow(@CurrentUser() user: JwtUser, @Param("username") username: string) {
    return this.social.follow(user.id, username);
  }

  @Delete("users/:username/follow")
  @HttpCode(204)
  unfollow(@CurrentUser() user: JwtUser, @Param("username") username: string) {
    return this.social.unfollow(user.id, username);
  }
}
