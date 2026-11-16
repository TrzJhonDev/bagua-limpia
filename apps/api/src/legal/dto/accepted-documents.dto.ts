import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsString, MaxLength, ValidateNested } from "class-validator";

export class AcceptedDocumentDto {
  @IsString()
  @MaxLength(40)
  key!: string;

  @IsString()
  @MaxLength(40)
  version!: string;
}

export class AcceptDocumentsDto {
  // La persona envía la versión que leyó: si cambió mientras tanto, se rechaza y debe leerla de nuevo.
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => AcceptedDocumentDto)
  acceptedDocuments!: AcceptedDocumentDto[];
}
