FROM perl:5.38-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    wget \
    && rm -rf /var/lib/apt/lists/*
RUN cpan -T MLEHMANN/CBOR-XS-1.87.tar.gz MLEHMANN/JSON-XS-4.06.tar.gz MLEHMANN/Types-Serialiser-1.01.tar.gz
RUN perl -MJSON::XS -MCBOR::XS -e 'die unless $JSON::XS::VERSION eq "4.06" && $CBOR::XS::VERSION eq "1.87"'
WORKDIR /app
COPY server.pl ./
RUN chmod +x server.pl
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=5s --start-period=10s --retries=10 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health || exit 1
CMD ["perl", "server.pl"]
