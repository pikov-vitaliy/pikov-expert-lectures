/* Учебная программа: объектный файл, который потом «прячется» среди исходников. */
unsigned int crc_step(unsigned int crc, unsigned char b)
{
    crc ^= b;
    for (int i = 0; i < 8; i++)
        crc = (crc >> 1) ^ (0xEDB88320u & (0u - (crc & 1u)));
    return crc;
}
