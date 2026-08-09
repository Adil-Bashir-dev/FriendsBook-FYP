import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ReportDocument = HydratedDocument<Report>;

/**
 * M4 report entry storage (D6=A).
 * AI re-scan / ModerationQueue processing deferred to M5.
 */
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Report {
  @Prop({ type: Types.ObjectId, ref: 'Post', required: true, index: true })
  postId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  reporterId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  reason!: string;

  @Prop({ required: true, default: 'RECORDED' })
  status!: string;

  createdAt?: Date;
}

export const ReportSchema = SchemaFactory.createForClass(Report);

ReportSchema.index({ postId: 1, reporterId: 1 });
