/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'us-east-1';
const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
const bucketName = process.env.AWS_S3_BUCKET_NAME || process.env.AWS_BUCKET_NAME || 'my-product-media-bucket';

export const isS3Configured = (): boolean => {
  return Boolean(
    accessKeyId && accessKeyId.trim() !== '' &&
    secretAccessKey && secretAccessKey.trim() !== '' &&
    bucketName && bucketName.trim() !== ''
  );
};

export const getS3ConfigInfo = () => {
  return {
    configured: isS3Configured(),
    bucketName: bucketName || null,
    region: region,
    hasAccessKey: Boolean(accessKeyId && accessKeyId.trim() !== ''),
    hasSecretKey: Boolean(secretAccessKey && secretAccessKey.trim() !== '')
  };
};

export async function uploadToS3(params: {
  fileName: string;
  fileData: string; // Base64 string or Data URL
  fileType: string;
  productId?: string;
}): Promise<{ mediaUrl: string; isS3: boolean; key: string; bucket: string; message: string }> {
  const { fileName, fileData, fileType, productId } = params;

  const cleanFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const pathPrefix = productId ? `products/${productId}` : 'products/uploads';
  const objectKey = `${pathPrefix}/${Date.now()}_${cleanFileName}`;

  let buffer: Buffer;
  if (fileData.startsWith('data:')) {
    const base64Content = fileData.split(',')[1];
    buffer = Buffer.from(base64Content, 'base64');
  } else {
    buffer = Buffer.from(fileData, 'base64');
  }

  if (isS3Configured()) {
    let activeRegion = region;
    try {
      const createClient = (reg: string) => new S3Client({
        region: reg,
        credentials: {
          accessKeyId: accessKeyId!,
          secretAccessKey: secretAccessKey!,
        },
      });

      let s3Client = createClient(activeRegion);

      const command = new PutObjectCommand({
        Bucket: bucketName,
        Key: objectKey,
        Body: buffer,
        ContentType: fileType || 'image/jpeg',
      });

      try {
        await s3Client.send(command);
      } catch (uploadErr: any) {
        // Detect target region from S3 endpoint redirect error header
        const targetRegion =
          uploadErr?.$response?.headers?.['x-amz-bucket-region'] ||
          uploadErr?.BucketRegion ||
          uploadErr?.region;

        if (targetRegion && targetRegion !== activeRegion) {
          console.log(`[AWS S3] Auto-correcting bucket endpoint region from '${activeRegion}' to '${targetRegion}'...`);
          activeRegion = targetRegion;
          s3Client = createClient(activeRegion);
          await s3Client.send(command);
        } else {
          throw uploadErr;
        }
      }

      const mediaUrl = `https://${bucketName}.s3.${activeRegion}.amazonaws.com/${objectKey}`;

      return {
        mediaUrl,
        isS3: true,
        key: objectKey,
        bucket: bucketName,
        message: `Successfully uploaded ${fileName} to AWS S3 bucket (${bucketName} in ${activeRegion})`
      };
    } catch (err: any) {
      console.warn('[AWS S3 Upload Warning]:', err.message || err);
    }
  }

  // Fallback mode when S3 credentials are missing or failing in sandbox environment
  const fallbackUrl = fileData.startsWith('data:') 
    ? fileData 
    : `data:${fileType || 'image/jpeg'};base64,${fileData}`;

  return {
    mediaUrl: fallbackUrl,
    isS3: false,
    key: objectKey,
    bucket: bucketName || 'configured-aws-s3-bucket',
    message: isS3Configured() 
      ? 'AWS S3 credential error fallback applied' 
      : 'Uploaded in local preview mode. (Configure AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY & AWS_S3_BUCKET_NAME in environment secrets for direct AWS S3 bucket uploads).'
  };
}

export async function deleteFromS3(objectKey: string): Promise<boolean> {
  if (!isS3Configured() || !objectKey) return false;
  let activeRegion = region;
  try {
    const createClient = (reg: string) => new S3Client({
      region: reg,
      credentials: {
        accessKeyId: accessKeyId!,
        secretAccessKey: secretAccessKey!,
      },
    });

    let s3Client = createClient(activeRegion);

    const command = new DeleteObjectCommand({
      Bucket: bucketName,
      Key: objectKey,
    });

    try {
      await s3Client.send(command);
    } catch (delErr: any) {
      const targetRegion =
        delErr?.$response?.headers?.['x-amz-bucket-region'] ||
        delErr?.BucketRegion ||
        delErr?.region;

      if (targetRegion && targetRegion !== activeRegion) {
        s3Client = createClient(targetRegion);
        await s3Client.send(command);
      } else {
        throw delErr;
      }
    }
    return true;
  } catch (err: any) {
    console.warn('[AWS S3 Delete Note]:', err.message || err);
    return false;
  }
}
